# Phase 3.5B — Raw Telemetry Consumption & Normalization Pipeline — Design

> **Status:** DESIGN ONLY — no code, no tables, no topics, no consumers.
> Parent: `docs/PHASE3.5A-DESIGN.md` (ingestion boundary, `RawTelemetryEvent` v1, `telemetry.raw`), `ARCHITECTURE-DECISIONS.md` ADR-0001 (delivery semantics unresolved), `docs/PHASE3-IDENTITY-ARCHITECTURE.md` (tenant isolation).
> Stack: NestJS/TS, Supabase (no ORM), Redis, Kafka (kafkajs), Pino, class-validator — same as 3.5A.

---

## 1. Responsibility of the Raw Telemetry Consumer

**Single responsibility:** *reliably consume `telemetry.raw`, validate envelope, deterministically normalize to a canonical domain model, and hand off to the next pipeline boundary — nothing else.*

Explicitly **in scope** for 3.5B:
- Subscribe to `telemetry.raw` (group `telemetry-normalizer`)
- `v` / schema validation
- JSON parse + structural validation (malformed → counted, logged, skipped per ADR-0001)
- Normalization (level, timestamp, message, service, trace/span, attributes) → `NormalizedTelemetryEvent`
- Tenant-preservation check (`organizationId`/`projectId` from envelope, never payload)
- Emit `NormalizedTelemetryEvent` to next boundary (see §13)
- Observability: lag, latency, counters, correlation via `eventId/ingestionId/projectId`

**Out of scope for 3.5B** (deferred to Phase 4):
- Persistence (DB, ClickHouse, etc.)
- Deduplication / idempotency enforcement (beyond `eventId` preservation)
- Anomaly detection / AI
- Correlation / incident engine
- Retry/DLQ beyond minimal log-and-skip + metrics (see §7)
- Rate limiting / backpressure beyond Kafka's natural `max.poll` flow

Failure domain isolation: consumer crash must not affect `POST /api/v1/ingest/logs` (ingestion is fire-and-forget producer). Consumer is stateless; can be restarted/replayed.

---

## 2. Kafka Consumer Group Strategy

### 2.1 Group name
`telemetry-normalizer` — one logical consumer group for all normalizer instances. Distinct from future groups: `telemetry-persister`, `ai-feature-extractor`, etc. Name is env-agnostic (no `live/test` prefix; that lives in `apiKey` env, not group).

Config (via `ConfigService`):
- `KAFKA_CONSUMER_GROUP_NORMALIZER = telemetry-normalizer` (default)
- `groupId` overridden per handler via `MessageSubscriber` port if needed, but default is this group.

### 2.2 Partition consumption
- `telemetry.raw` is partitioned by `projectId` (ingestion sets `key=projectId`). `DefaultPartitioner` hashes key → partition, so all events for a single project land on same partition (per `src/infrastructure/kafka/kafka.providers.ts` ADR-0001 pinned).
- Consumer subscribes `fromBeginning: false` (only new events after deployment). `eachMessage` processes sequentially per partition.

### 2.3 Ordering guarantees
- **Per-project ordering:** guaranteed (same `projectId` → same partition → single consumer in group processes partition sequentially). This is intentional for future per-project sequence models.
- **Cross-project ordering:** *not* guaranteed (different projects map to different partitions, possibly different consumers). No global ordering — not needed.

### 2.4 Horizontal scaling
- Run N instances of the NestJS app (or N pods) with same `groupId=telemetry-normalizer` → Kafka coordinator rebalances partitions across members. Each partition assigned to exactly one member at a time.
- Throughput scales with partitions. Recommendation: `telemetry.raw` with `12–24 partitions` initially (over-partitioned for future growth; single broker dev uses 1, prod uses ≥12).
- Rebalance is cooperative; consumer must handle `eachMessage` idempotently because rebalance may cause redelivery (at-least-once).

### 2.5 Why projectId as key (not eventId)
- `eventId` is unique per log → round-robin would destroy per-project ordering and locality.
- `projectId` key gives both ordering and locality for future per-project caches (e.g., attribute dictionaries). `eventId` is used for *idempotency* (see §8), not partitioning.

---

## 3. Lifecycle

```
Kafka telemetry.raw (topic, 12-24p, key=projectId, value=RawTelemetryEvent JSON, v=1)
    ↓ (poll, group telemetry-normalizer, at-least-once)
RawTelemetryConsumer (infra, implements MessageSubscriber)
    ↓
schema/version validation (is v==1? is envelope shape valid?)
    ├─ unsupported v → log warn + metric validation_failure{reason=unsupported_version} → skip (no throw, ADR-0001)
    ├─ malformed JSON / missing required fields → metric + log → skip
    └─ valid → continue
    ↓
normalization (TELEMETRY_NORMALIZER port, pure function)
    ├─ level canonicalization (debug/info/warn/error/fatal, unknown → info)
    ├─ timestamp normalization (see §5)
    ├─ message/service/trace sanitization
    ├─ attributes filtering (max 50 keys, string length caps)
    └─ produces NormalizedTelemetryEvent (domain, no transport fields)
    ↓
tenant re-validation (organizationId/projectId still present, never from payload)
    ↓
NORMALIZED_TELEMETRY_SINK port
    ├─ 3.5B: publish to `telemetry.normalized` via MessagePublisher (key=projectId)
    └─ future 4.x: also call persistence sink (injected composite)
    ↓
future pipeline: persistence | anomaly detection | correlation → incidents
```

Every step is **synchronous per message** (no internal queue) to keep lag observable and to avoid hiding backpressure. `processMessage` is `async`, `await`s normalizer + sink; on throw, handled per §6/§7.

---

## 4. Canonical NormalizedLog Domain Model

**Separation of concerns:**

| Layer | Type | Contains | Example |
|-------|------|----------|---------|
| **Transport envelope** | `RawTelemetryEvent` (3.5A) | `eventId, ingestionId, organizationId, projectId, apiKeyId, ingestedAt, receivedAt, source, payload, v` | Kafka `telemetry.raw` value |
| **Normalized telemetry** | `NormalizedTelemetryEvent` (3.5B) | `eventId, ingestionId, organizationId, projectId, timestamp (normalized), ingestedAt, source (normalized), level (canonical), message (trimmed/truncated), service (canonical), traceId?, spanId?, attributes (filtered), normalizedAt, v` | Domain passed to sink |
| **Infrastructure metadata** | `DeliveryMetadata` (`topic/partition/offset`) + `Kafka headers` | `partition, offset, timestamp (broker)` | Not part of domain, only for logging/metrics/DLQ |

**Why not reuse `RawTelemetryEvent`:** Raw contains `apiKeyId` (ingestion auth) and raw `payload` shape which is transport-coupled; normalized is the *stable* domain that Phase 4+ can depend on without knowing ingestion details. `apiKeyId` is *dropped* after ingestion (not needed downstream; tenant is `org/project`), `source.collector` normalized, `status` not yet.

```ts
// src/telemetry/domain/normalized-telemetry.event.ts — 3.5B canonical
export interface NormalizedTelemetryEvent {
  // Identity — preserved from raw (never regenerated)
  eventId: string;        // uuid v4
  ingestionId: string;    // uuid v4 (batch correlation)
  organizationId: string; // uuid, from raw.organizationId (validated)
  projectId: string;      // uuid, from raw.projectId (validated)

  // Timing — normalized
  timestamp: string;      // ISO8601, canonical event time (client or ingestedAt fallback, see §5)
  ingestedAt: string;     // ISO8601, original ingestion time (preserved)
  normalizedAt: string;   // ISO8601, when normalizer ran (now)

  // Source — normalized
  source: {
    service: string;      // canonical: lowercase, trimmed, default 'unknown', max 64
    ip?: string;          // original source.ip, if present and valid IPv4/6
    collector: string;    // 'api' v1
  };

  // Payload — canonical
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal'; // see §5
  message: string;        // trimmed, truncated to 4096
  traceId?: string;       // sanitized, max 64 hex
  spanId?: string;        // sanitized, max 64 hex
  attributes?: Record<string, unknown>; // filtered, max 50 keys, values truncated

  v: 1; // normalized schema version (distinct from raw v)
}
```

No `apiKeyId`, no `receivedAt` duplication, no `projectId` inside `attributes`.

---

## 5. Normalization Rules

All rules are **deterministic, pure, no I/O**, idempotent (normalizing twice yields same result).

### 5.1 `level`
- Input: `raw.payload.level` (free-form from DTO, but DTO already restricts to `debug/info/warn/error/fatal`; raw may contain legacy values if produced before DTO existed).
- Normalize: `toLowerCase().trim()` → map:
  - `debug, info, warn, warning (→warn), error, fatal, critical (→fatal), panic (→fatal)`
  - Unknown / missing / non-string → `info` (and increment `normalization.level_fallback`)
  - Output is always one of `debug/info/warn/error/fatal`.

### 5.2 `timestamp`
- Input priority: `raw.timestamp` (client ISO8601) if present and `Date.parse` valid and within `[ingestedAt - 7d, ingestedAt + 5m]` (prevents 1970 or 2050 skew); else `raw.ingestedAt`.
- Output: `new Date(chosen).toISOString()` (always ISO8601 UTC).
- If `raw.timestamp` is invalid or out of window, use `ingestedAt` and log `debug` with `reason=timestamp_out_of_window`.

### 5.3 `message`
- Trim Unicode whitespace (`trim()`), collapse consecutive `\s`? No — preserve original whitespace except trim ends, to not mangle stack traces.
- If missing/non-string/empty after trim → `"(empty)"` (and metric `message_empty`).
- Truncate to `4096` characters (preserves head, appends `…[truncated]` if cut). Prevents malicious 1MB message.

### 5.4 `service`
- Input: `raw.source.service` (DTO.service or `unknown`).
- Normalize: `toLowerCase().trim()`, replace `[^a-z0-9-_]` with `-`, truncate to `64`, default `unknown` if empty.
- e.g. `"API "` → `"api"`, `"My Service!"` → `"my-service-"`.

### 5.5 `traceId` / `spanId`
- If present, `trim()`, allow `[0-9a-fA-F-]{1,64}`, else drop (log `debug` `traceId_sanitized`).
- Truncate to `64`, lowercase.

### 5.6 `attributes`
- Input: `raw.payload.attributes` (optional `Record<string,unknown>`).
- Filter:
  - Keep at most **50 keys** (sorted keys, take first 50; metric `attributes_truncated` if >50).
  - Keys: `trim()`, `toString()`, max `128` chars, drop if empty after trim, drop if `__proto__`/`constructor` (prototype pollution).
  - Values: if `string` → truncate to `1024`; if `number` → keep if finite else drop; if `boolean` → keep; if `null` → keep; if `object/array` → `JSON.stringify` then truncate to `1024` (or drop if too complex) — never throw on `JSON.stringify`.
  - Drop keys where value becomes `undefined` after sanitization.
- Never allow `attributes.organizationId`/`projectId`/`apiKeyId` to override tenant (see §9) — if present, rename to `attributes._original_organizationId` and log `warn`.

### 5.7 Malformed/missing fields
- `payload` missing → already caught in validation (→ skip, see §6).
- `payload.level` missing → fallback to `info` (see 5.1) — **not** a hard failure, since level is recoverable.
- `organizationId`/`projectId` missing → **hard failure** → skip + `validation_failure{reason=missing_tenant}` (tenant is non-recoverable).

### 5.8 Unknown attributes
- Preserve unknown keys (up to 50) as-is after sanitization — do not drop silently beyond the 50-cap. Future schema can promote them to first-class fields.

---

## 6. Validation and Failure Handling

Distinguish **five** failure classes; handling differs:

| Class | Example | Detection | Handling (3.5B) | Metric label | Log level |
|-------|---------|-----------|-----------------|--------------|-----------|
| **A. Malformed Kafka message** | `message.value` null, not JSON, not object | `decodeMessage` JSON.parse catch (in `KafkaConsumerRunner`) | **Skip** (return undefined), `warn` + `malformed_message_skipped`, commit offset (do not block partition) | `malformed` | `warn` |
| **B. Unsupported schema version** | `RawTelemetryEvent.v !== 1` | `if (raw.v !== 1)` | **Skip** (log `warn`, metric `unsupported_version`), commit | `unsupported_version` | `warn` |
| **C. Invalid telemetry payload** | missing `eventId`, `ingestedAt` invalid ISO, `payload.message` missing, `organizationId` not uuid | `isValidRawEvent` structural check (zod-like manual, no throw) | **Skip** (metric `invalid_payload{reason=missing_message}`), commit — *permanent* failure, retry would not help | `invalid_payload` | `warn` |
| **D. Temporary infrastructure failure** | `projectRepo.findBy...` timeout, Redis down (if sink uses cache), `MessagePublisher.publish` network error, `supabase` 5xx | `try/catch` around sink publish / any async I/O *inside* `processMessage` | **Do not commit silently** — log `error` with `eventId` + `error.message`, increment `processing_failure`, **let error bubble to `KafkaConsumerRunner.processMessage` which logs `Message handler failed` and continues** — per ADR-0001 log-and-skip scaffolding. No retry in 3.5B, but counted as `failure`. (If we threw, `kafkajs` would still commit offset because `eachMessage` auto-commits; we document that retry is deferred.) | `processing_failure` | `error` |
| **E. Permanent processing failure** | `projectId` not found in DB (deleted project), `slug` invariant violation | Same as D but detected via domain check | Same as D: **skip** (log `error`, metric), but **do not** republish to DLQ in 3.5B — DLQ is deferred (see §7) | `permanent_failure` | `error` |

**Key principle for 3.5B:** *All* validation failures (A/B/C) are **permanent skips** (commit offset); *all* infra failures (D/E) are **logged and skipped** as well (commit) *in 3.5B* — we do **not** implement retry/DLQ yet (see §7 for why). This is the ADR-0001 scaffolding, with metrics added.

Pseudo:

```ts
async handle(raw: unknown, meta: DeliveryMetadata) {
  if (!isValidRawEvent(raw)) { metrics.inc('validation_failure', {reason}); logger.warn({eventId, reason}); return; }
  if (raw.v !== 1) { metrics.inc('unsupported_version'); logger.warn({eventId, v: raw.v}); return; }
  try {
    const normalized = normalizer.normalize(raw); // pure
    await sink.emit(normalized); // publish to telemetry.normalized
    metrics.inc('success');
  } catch (e) {
    metrics.inc('processing_failure');
    logger.error({eventId: raw.eventId, ingestionId: raw.ingestionId, projectId: raw.projectId, error: e.message}, 'Normalization or sink failed');
    // ADR-0001: do not rethrow to DLQ in 3.5B, just counted skip
  }
}
```

---

## 7. Retry/DLQ Behavior (ADR-0001)

**ADR-0001 remains authoritative and UNRESOLVED BY DESIGN.** We must not silently invent `exactly-once`, `3 retries + DLQ`, `idempotent consumer`.

### 7.1 What must remain unresolved in 3.5B
- **Delivery semantics:** at-most-once vs at-least-once vs effectively-once. Requires event identity + idempotency + consumer commit strategy.
- **Producer idempotence:** currently `idempotent:false` (pinned `DefaultPartitioner`); enabling idempotence interacts with retries.
- **Consumer acknowledgment:** `kafkajs` `eachMessage` auto-commits; manual commit not yet introduced.
- **Retry counts / backoff:** arbitrary `3 retries` would be invented.
- **DLQ guarantees:** DLQ topic name, retention, alerting, replay.

These will be decided together with **event identity + dedup + ordering + partitioning** when telemetry contracts are finalized (Phase 4).

### 7.2 Minimum behavior required for 3.5B (not inventing guarantees)
- **At-least-once via Kafka + log-and-skip:** `KafkaConsumerRunner.processMessage` already logs `Message handler failed` and continues (does not crash partition). We keep that.
- **Do not crash consumer on bad message:** All validation paths `return` without throw.
- **Do not block partition on infra failure:** `catch` → log `error` → increment `failure` → `return` (commit). This is *intentionally* lossy for bad data, but preserves availability.
- **Expose metrics for future retry/DLQ decision:** `consumed_total`, `success_total`, `failure_total{reason}`, `validation_failure_total{reason}`, `lag` (via `kafka-consumer-lag` metric), so when we later design DLQ we have data to size it.

### 7.3 What will be designed before changing ADR-0001 (Phase 4 ADR)
Proposed ADR-0007 (not now): `telemetry processing delivery semantics` — must cover:
- `eventId` as dedup key (unique `projectId+eventId`), `ingestionId` as batch id, `NORMALIZED_TELEMETRY_SINK` idempotency (upsert on `eventId`)
- Producer `idempotent: true` + `acks: all` + `retries: 3` vs unbounded
- Consumer `eachBatch` + manual `commitOffsets` after sink success (at-least-once) vs auto-commit
- DLQ topic `telemetry.invalid` + `telemetry.failed` with headers `x-failure-reason`, retention 7d, alert on `dlq lag >0`
- Ordering: `projectId` key preserved, `max.in.flight` 1 per partition
Until that ADR is accepted, 3.5B stays on log-and-skip.

---

## 8. Idempotency Strategy

**Current generation (3.5A):**
- `ingestionId` = uuid v4 per HTTP batch (1 batch → N events share same `ingestionId`)
- `eventId` = uuid v4 per log entry (1 event = 1 id)

**Do NOT assume `eventId` ⇒ exactly-once today.**

- In 3.5B, `eventId` is **preserved** into `NormalizedTelemetryEvent` and **not** used for dedup (no `SELECT ... WHERE eventId` check). Consumer is at-least-once, so duplicates are possible on rebalance.
- Future idempotency (Phase 4) can be **effectively-once** via:
  ```sql
  -- normalized_events (future)
  create table normalized_events (
    event_id uuid primary key,
    project_id uuid not null,
    -- ...
    unique (project_id, event_id) -- per-project dedup
  );
  -- sink does INSERT ... ON CONFLICT (project_id, event_id) DO NOTHING
  ```
  Or via Redis `SETNX dedup:eventId EX 24h` if persistence is not yet DB.

**What 3.5B does:** *only* preserves `eventId`/`ingestionId` through normalization so that future dedup is possible without re-ingestion. No dedup logic in 3.5B consumer.

---

## 9. Tenant Isolation

**Every normalized event MUST retain `organizationId` + `projectId` from `RawTelemetryEvent` (which came from `ApiKeyGuard` context).**

- **Allowed source:** `RawTelemetryEvent.organizationId` / `projectId` — already validated as `belongs to apiKey.projectId` at ingestion.
- **Forbidden sources:** `payload.service`, `attributes`, `attributes.organizationId`, `traceId`, `message` — never derive tenant from these.
- **Renaming defense:** If `raw.payload.attributes` contains `organizationId`/`projectId`/`apiKeyId`, normalizer renames to `_original_organizationId` etc. and logs `warn` (prevents confused-deputy where client spoofs tenant via attributes).
- **Repository contract:** Any future persistence of normalized events **must** filter `WHERE organization_id = :ctxOrgId` — but normalizer itself is tenant-agnostic (it just preserves the two ids).

---

## 10. Observability for the Consumer Itself

**Structured logs (Pino, JSON, no raw keys):**

| Log | When | Fields |
|-----|------|--------|
| `Raw message consumed` | `debug` per message | `eventId, ingestionId, projectId, topic, partition, offset` |
| `Validation failed, skipping` | `warn` | `eventId?, ingestionId?, projectId?, reason, rawV, error` (no payload) |
| `Normalization succeeded` | `debug` | `eventId, projectId, latencyMs` |
| `Normalization or sink failed` | `error` | `eventId, ingestionId, projectId, error, stack, latencyMs` |
| `Message handler failed` | `error` (from `KafkaConsumerRunner`) | `topic, partition, offset, reason` (already exists) |

**Metrics (Pino + future Prometheus; design only, no implementation in 3.5B unless trivial):**

- `telemetry_raw_consumed_total{topic}` — inc per `eachMessage` entry (even if malformed)
- `telemetry_normalized_success_total{projectId?}` — inc on sink success (label cardinality: consider `projectId` high-cardinality → use `org` bucket or no label in Prometheus; better to log `projectId` and aggregate via logs)
- `telemetry_normalized_failure_total{reason}` — `reason in [malformed, unsupported_version, invalid_payload, processing_failure]`
- `telemetry_normalization_duration_ms` — histogram, `observe(latency)`
- `kafka_consumer_lag{partition}` — gauge via `admin.fetchOffsets` vs `consumer` position (or `kafkajs` `consumer.events.FETCH`); for 3.5B, log `lag` periodically, not Prometheus.

**Correlation:** Every log includes `eventId`/`ingestionId`/`projectId` so that `ingestionId` can be grepped from HTTP `202` response through to `telemetry.normalized`.

---

## 11. Module Boundaries

```
src/telemetry/
  domain/
    raw-telemetry.event.ts             // re-export from ingestion (or own copy) — RawTelemetryEvent v1
    normalized-telemetry.event.ts      // NormalizedTelemetryEvent v1 (new)
    telemetry-normalizer.port.ts       // TELEMETRY_NORMALIZER token
    normalized-sink.port.ts            // NORMALIZED_TELEMETRY_SINK token
  application/
    telemetry-normalizer.service.ts    // pure normalize(raw) → normalized (no Kafka, no DB)
  infrastructure/
    kafka/
      raw-telemetry.consumer.ts        // RawTelemetryConsumer implements MessageHandler, uses TELEMETRY_NORMALIZER + NORMALIZED_SINK
      normalized-kafka.sink.ts         // NormalizedKafkaSink implements NORMALIZED_TELEMETRY_SINK via MessagePublisher (topic telemetry.normalized)
    // future: persistence sink, etc.

src/ingestion/ remains as is (produces RawTelemetryEvent)
```

**Alternative considered:** Put consumer in `src/ingestion/` — rejected. Ingestion is producer-side (HTTP → Kafka); telemetry is consumer-side (Kafka → domain). Separate `telemetry` module keeps `ingestion` unaware of normalization and vice versa.

**Kafka-specific code only in `infrastructure/kafka/`** — `RawTelemetryConsumer` depends on `Kafka` via `MessageSubscriber` port, never `kafkajs` directly in application.

**Keep NestJS out of domain:** `NormalizedTelemetryEvent` is plain TS, no decorators.

---

## 12. Interfaces/Ports

```ts
// src/telemetry/domain/telemetry-normalizer.port.ts
export const TELEMETRY_NORMALIZER = Symbol('TELEMETRY_NORMALIZER');
export interface TelemetryNormalizer {
  normalize(raw: RawTelemetryEvent): NormalizedTelemetryEvent; // throws on unrecoverable (e.g. missing tenant) — caller maps to skip
}

// src/telemetry/domain/normalized-sink.port.ts
export const NORMALIZED_TELEMETRY_SINK = Symbol('NORMALIZED_TELEMETRY_SINK');
export interface NormalizedSink {
  emit(event: NormalizedTelemetryEvent): Promise<void>;
}

// src/messaging/message-consumer.port.ts (already exists, reused)
// MessageHandler { topic: 'telemetry.raw', handle(payload, metadata) }

// Implementation wiring (3.5B):
// TelemetryModule imports MessagingModule, provides:
//   { provide: TELEMETRY_NORMALIZER, useClass: DefaultTelemetryNormalizer }
//   { provide: NORMALIZED_TELEMETRY_SINK, useClass: NormalizedKafkaSink } // wraps MESSAGE_PUBLISHER
//   RawTelemetryConsumer (OnModuleInit → subscriber.subscribe({topic: 'telemetry.raw', handle}))
```

**Domain/application never imports `kafkajs`.** `RawTelemetryConsumer` is the only place that knows `KAFKA_CLIENT` / `MessageSubscriber`.

---

## 13. Future Pipeline Boundary: `telemetry.normalized`

**Decision for 3.5B: Publish `NormalizedTelemetryEvent` to *another Kafka topic* `telemetry.normalized` (key=`projectId`), not direct in-process call.**

**Justification:**

| Option | Pros | Cons | Verdict |
|--------|------|------|---------|
| **A. Direct in-process call** (`normalizer → persistenceService.store()`) | Lower latency, no extra topic, simpler | Couples normalizer to persistence scaling; persistence failure blocks normalizer partition; AI cannot consume normalized without duplicating normalizer logic; violates "Kafka for async" rule | Rejected for 3.5B (would need refactoring in Phase 4) |
| **B. Kafka `telemetry.normalized`** (`normalizer → MessagePublisher → telemetry.normalized`) | Decouples producer/consumer rates; persistence and AI can be independent consumer groups on same topic; replay possible; aligns with `PROJECT.md` pipeline `telemetry.normalized → telemetry.features → ai.inference`; preserves per-project ordering via same key | Extra topic, extra latency (~ms) | **Chosen** — matches approved pipeline diagram and keeps 3.5B stateless |

**Topic config (not created in 3.5B):** `telemetry.normalized`, `12-24 partitions`, `retention 7d`, `key=projectId`, `value=NormalizedTelemetryEvent JSON`, `v:1` envelope.

**Future consumers on `telemetry.normalized`:**
- `persistence-consumer` (Phase 4) → Supabase `telemetry.events`
- `feature-extractor` (Phase 5) → `telemetry.features`
- `replay` tool for backfill

3.5B's `NormalizedKafkaSink` is the *only* writer to this topic; no other module publishes there.

---

## 14. Security Requirements

- **Never log raw API keys:** `RawTelemetryEvent` has no `rawKey`, only `apiKeyId`; logs contain `projectId/eventId/ingestionId`, never `prefix` or `hash`. Pino redact already covers `req.headers.authorization` / `x-api-key`.
- **Never trust tenant IDs from arbitrary fields:** As §9, only `RawTelemetryEvent.organizationId/projectId` (from `ApiKeyGuard`) are trusted; `attributes` spoof renamed.
- **Prevent oversized messages:** `IngestLogsRequestDto` already limits `logs 1..100`, `message 8192`, `service 128`, `attributes` 50 keys; normalizer re-enforces truncate (`message 4096`, `attributes 50×1024`) as second line.
- **Prevent attribute explosion:** 50 keys max, 1024 value cap, drop `__proto__`, sort keys for determinism (prevents zip-bomb).
- **Prevent malicious strings from destroying logs:** Sanitize `message`/`service`/`traceId` (`trim`, `truncate`, replace non-printable? — keep as-is but truncate; log `payload` never includes raw `attributes` dump beyond metric).
- **Preserve correlation:** `eventId`/`ingestionId`/`projectId` in every log; `x-request-id` from ingestion is *not* propagated to `RawTelemetryEvent` (ingestion is batch), but `ingestionId` serves same purpose.

---

## 15. Testing Strategy

| Scenario | Setup | Expected |
|----------|-------|----------|
| **Valid event** | `RawTelemetryEvent` with all fields valid, `v=1` | `NormalizedTelemetryEvent` with canonical `level=warn` from `Warning`, `timestamp` preserved, `service` lowercased, `attributes` filtered to 50 |
| **Malformed event** | `message.value = null` or `JSON.parse` fails | `malformed` metric inc, `warn` log, offset committed, no throw, consumer stays up |
| **Unsupported version** | `v=2` | `unsupported_version` inc, skip |
| **Missing fields** | `payload` missing, `eventId` missing | `invalid_payload` inc, skip |
| **Invalid timestamp** | `timestamp: "not-a-date"` or `+10 years` | fallback to `ingestedAt`, `debug` log, still success |
| **Invalid level** | `level: "VERBOSE"` | fallback to `info`, metric `level_fallback` |
| **Attribute overflow** | 60 keys, value 2000 chars, `__proto__` key | truncated to 50, value 1024, `__proto__` dropped, metric `attributes_truncated` |
| **Tenant isolation** | `raw` with `organizationId=A` but `payload.attributes.organizationId=B` | normalized keeps `A`, renames `B` to `_original_organizationId`, no trust |
| **Consumer failure** | `NormalizedSink.emit` throws `ECONNREFUSED` | `processing_failure` inc, `error` log with `eventId`, offset committed (log-and-skip per ADR-0001) — *not* retry |
| **Normalization determinism** | Same raw input twice | Same normalized output (including `normalizedAt` differs, but other fields identical) — test with frozen `Date.now` |

**Unit:** `DefaultTelemetryNormalizer.normalize` pure tests (all above, no Kafka, no DB). **Integration:** `RawTelemetryConsumer` with in-memory `MessageSubscriber` stub + `NormalizedSink` spy, verifying `findByIdAndOrganization` never called (consumer is tenant-preserving, not tenant-checking).

---

## 16. Decisions Made / Deferred / Assumptions / Risks / ADRs

### Decisions made (3.5B)
- Group `telemetry-normalizer`, key `projectId`, per-project ordering, horizontal scaling via partitions.
- `RawTelemetryEvent` → `NormalizedTelemetryEvent` separation; `apiKeyId` dropped after ingestion.
- Normalization is pure, deterministic, truncating, never throws on recoverable fields (level fallback).
- `telemetry.normalized` Kafka topic (not direct call) as next boundary.
- Ports `TELEMETRY_NORMALIZER` + `NORMALIZED_TELEMETRY_SINK`, Kafka only in `infrastructure/kafka`.
- Module `src/telemetry/` separate from `src/ingestion/`.

### Decisions deferred (require future ADR before changing ADR-0001)
- **Delivery semantics** (exactly-once, DLQ, retry count, idempotence) — stays `log-and-skip` in 3.5B, metrics added for sizing.
- **Idempotency enforcement** (unique `projectId+eventId` DB constraint vs Redis dedup) — `eventId` preserved but not enforced.
- **DLQ topic names/retention/replay** — not created.
- **Consumer commit strategy** (auto-commit vs manual `commitOffsets` after sink) — stays auto-commit (`kafkajs` default).
- **Persistence schema** for normalized events (ClickHouse vs Supabase, retention).

### Assumptions
- `telemetry.raw` has ≤1M messages/day per project (12 partitions sufficient); if larger, repartition.
- `RawTelemetryEvent` JSON fits Kafka `max.message.bytes` (1MB); ingestion already caps batch 100 × 8192.
- `projectId` cardinality << `eventId` cardinality, so `projectId` key gives good distribution (not hot partition).

### Risks
- **Silent data loss on bad messages:** log-and-skip could hide systematic producer bug (e.g., all `v=2` dropped). Mitigation: `validation_failure` metric alert `>0` + `warn` log with `rawV`; dashboard on `consumed vs success`.
- **Hot partition:** single tenant spamming `projectId` could saturate one partition while others idle. Mitigation: monitor `produce lag per partition`, future per-project rate limiting (Phase 4).
- **Rebalancing duplicates:** without dedup, AI may see duplicate `eventId`. Mitigation: `eventId` preserved for future `ON CONFLICT DO NOTHING`.

### ADRs that would be required before changing ADR-0001 semantics
- **ADR-0007: Telemetry processing delivery semantics** — defines `eventId` dedup, producer `idempotent:true`, consumer `eachBatch` + manual commit, DLQ `telemetry.invalid` / `telemetry.failed`, ordering `projectId` key, alerting.
- **ADR-0008: Normalized persistence** — defines where `NormalizedTelemetryEvent` is stored and its retention/order.

**No code, no tables, no topics, no consumers were created — only this document.**

