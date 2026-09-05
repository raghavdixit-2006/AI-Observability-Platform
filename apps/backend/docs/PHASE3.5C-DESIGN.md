# Phase 3.5C — Normalized Telemetry Persistence — Design

> **Status:** DESIGN BEFORE CODE — Phase 3.5C adds only `telemetry.normalized → PostgreSQL`. No API, no AI, no DLQ, no retry. ADR-0001 remains intact.
> Parent: `docs/PHASE3.5B-DESIGN.md` (consumer `telemetry-normalizer`, `NormalizedTelemetryEvent` v1, `telemetry.normalized`), `docs/PHASE3.5A-DESIGN.md` (ingestion), `docs/PHASE3-IDENTITY-ARCHITECTURE.md` (tenant isolation).
> Stack: NestJS/TS, Supabase PostgreSQL (no ORM), Redis, Kafka (kafkajs), Pino — same as 3.5A/B.

---

## 1. Persistence Model

**Purpose:** Durably store the **already-normalized** event for future query, replay, and AI. The consumer is **not** a query layer — it only appends.

**Model:** One row per `NormalizedTelemetryEvent`. No joins at write time. No enrichment beyond preserving the normalized fields. The table is **append-only** (no updates except `updated_at` trigger, which is a no-op for immutable events).

**Ownership:** `organization_id` + `project_id` are **first-class columns**, never derived from `attributes`/`message`/`service`. They are the partition key for tenancy and the idempotency scope.

**Lifecycle:** Insert once, never mutate (except `updated_at` via trigger). Soft-delete is **not** needed for telemetry (retention will hard-delete by time, not per-row delete). `deleted_at` is omitted intentionally to keep the table lean; if soft-delete is ever needed, it is a new ADR.

---

## 2. Table Schema

**Table:** `public.telemetry_events`

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | `PK default gen_random_uuid()` | Surrogate, not the idempotency key; allows `project_id+event_id` dedup without exposing internal PK |
| `organization_id` | `uuid` | `NOT NULL, FK organizations.id ON DELETE RESTRICT` | Tenant root |
| `project_id` | `uuid` | `NOT NULL, FK projects.id ON DELETE RESTRICT` | Tenant scope, partition key for Kafka |
| `event_id` | `uuid` | `NOT NULL` | Normalized `eventId` (uuid v4, per log) |
| `ingestion_id` | `uuid` | `NOT NULL` | Batch correlation |
| `timestamp` | `timestamptz` | `NOT NULL` | Canonical event time (normalized, see 3.5B §5.2) |
| `ingested_at` | `timestamptz` | `NOT NULL` | Ingestion time (preserved) |
| `level` | `varchar(16)` | `NOT NULL, check (level in ('debug','info','warn','error','fatal'))` | Canonical level |
| `message` | `varchar(4096)` | `NOT NULL` | Trimmed/truncated by normalizer |
| `service` | `varchar(64)` | `NOT NULL` | Canonical service (`unknown` default) |
| `trace_id` | `varchar(128)` | nullable | Hex, 1-64 |
| `span_id` | `varchar(128)` | nullable | Hex, 1-64 |
| `attributes` | `jsonb` | `NOT NULL default '{}'::jsonb` | Normalized attributes (≤50 keys, ≤1024 per value) |
| `created_at` | `timestamptz` | `NOT NULL default now()` | Insertion time (observability, not event time) |

*No `apiKeyId`, no `rawKey`, no `keyHash`, no `passwordHash` — normalized already dropped `apiKeyId`.*

**Foreign keys:** `ON DELETE RESTRICT` (prompt requirement) — deleting an `organization`/`project` that still has telemetry must be blocked at DB level; retention hard-delete will be explicit `DELETE FROM telemetry_events WHERE timestamp < cutoff` before deleting the project/organization. This prevents accidental cascade loss.

**Reuses existing helpers:** `pgcrypto` (`gen_random_uuid()` already enabled in 3.1), `handle_updated_at()` trigger (already exists, but telemetry is append-only so trigger is optional; we add it for consistency, it will fire on `UPDATE` which should never happen).

---

## 3. Indexes (observability query driven)

**Uniqueness / idempotency (required):**
- `UNIQUE (project_id, event_id)` — database-level dedup, per-project scope (same `eventId` in different projects is allowed). This is the idempotency key.

**Query patterns (prompt minimum + justified):**
- `(project_id, timestamp DESC)` — *recent project logs* (`WHERE project_id=:p ORDER BY timestamp DESC LIMIT 100`) — most common.
- `(organization_id, project_id, timestamp DESC)` — *org+project recent logs* (for future cross-project org view, even though current queries are project-scoped, this composite supports both).
- `(project_id, service, timestamp DESC)` — *service filtering* (`WHERE project_id=:p AND service=:s ORDER BY timestamp DESC`).
- `(project_id, level, timestamp DESC)` — *level filtering* (`WHERE project_id=:p AND level=:l`).

**Not added in 3.5C:** Dozens of GIN indexes on `attributes`, `trace_id`/`span_id` indexes, `ingestion_id` index — deferred until query analytics phase proves need (avoid write amplification). `event_id` is covered by the unique index's first column `project_id`, but a separate `UNIQUE` already indexes `project_id` prefix, so no extra `project_id` index needed beyond the unique.

**Example DDL:**

```sql
create unique index telemetry_events_project_event_unique
  on telemetry_events (project_id, event_id);
create index telemetry_events_project_timestamp
  on telemetry_events (project_id, timestamp desc);
create index telemetry_events_org_project_timestamp
  on telemetry_events (organization_id, project_id, timestamp desc);
create index telemetry_events_project_service_timestamp
  on telemetry_events (project_id, service, timestamp desc);
create index telemetry_events_project_level_timestamp
  on telemetry_events (project_id, level, timestamp desc);
```

---

## 4. Tenant Isolation

**Canonical tenant identity:** `NormalizedTelemetryEvent.organizationId` + `NormalizedTelemetryEvent.projectId` — already validated as belonging to the `apiKey.projectId` at ingestion ( `ApiKeyGuard → projectRepo.findByIdAndOrganization` ) and preserved through `RawTelemetryEvent` → `NormalizedTelemetryEvent`. The persistence layer **never** re-derives tenant from `service`, `message`, `attributes`, `traceId`, `spanId`.

**Enforcement points:**

1. **Consumer → Service:** `NormalizedTelemetryConsumer` receives `NormalizedTelemetryEvent` with `organizationId/projectId`; it does **not** parse `attributes.organizationId`.
2. **Service → Repository:** `TelemetryPersistenceService.persist(event)` calls `repository.create(event)` where `event` already contains `organizationId/projectId`. The service optionally re-validates `project.organization_id === event.organizationId` via `projectRepo.findByIdAndOrganization` (defense in depth, but not required if we trust the normalized event's provenance; we will do a lightweight check and fail closed if mismatch, without leaking).
3. **Repository → DB:** Every `INSERT` includes explicit `organization_id` and `project_id` columns; every future `SELECT` **must** be `WHERE organization_id=:o AND project_id=:p` (and for idempotency, `AND event_id=:e`). No `findById(id)` without tenant.

**Invariant that remains:** `project.organization_id === telemetry.organization_id` — if a `NormalizedTelemetryEvent` arrives with `projectId` belonging to a different `organizationId` (should never happen because `telemetry.raw` was produced from a correctly scoped `apiKey`), the service will detect via `projectRepo.findByIdAndOrganization` returning null and treat as `invalid_payload` → skip (not persisting cross-tenant).

---

## 5. Event Identity / Idempotency Strategy

**Problem:** Kafka is at-least-once (ADR-0001 `log-and-skip`, `fromBeginning:false`, no idempotent producer). Rebalances, restarts, or `MessagePublisher` retries can redeliver the same `RawTelemetryEvent` → same `NormalizedTelemetryEvent` (same `eventId`) → would create duplicate rows.

**3.5C solution — database-level idempotency (no Redis):**

- `UNIQUE (project_id, event_id)` on `telemetry_events`.
- **Consumer flow:**

```
INSERT INTO telemetry_events (...) VALUES (...)
  ON CONFLICT (project_id, event_id) DO NOTHING
```

  In Supabase client terms: `insert(...).select()` will throw `23505` on conflict if not using `onConflict`. Instead, we will `insert` and catch `23505` as *success* (idempotent).

- **Preferred behavior:**

```
INSERT
  ↓ success → persisted → commit (success)
  ↓ 23505 duplicate → already persisted → commit (success, idempotent)
  ↓ other DB error → processing_failure (log error, metric, skip — ADR-0001)
```

- **Why not Redis `SETNX`?** Prompt forbids Redis idempotency in 3.5C. DB unique is sufficient, durable, and requires no extra infra.

- **Why not exactly-once Kafka?** Would require `enable.idempotence=true`, `acks=all`, `transactional.id`, `eachBatch` + manual `commitOffsets` — all deferred per ADR-0001. The `UNIQUE` constraint makes persistence *effectively idempotent* even though Kafka delivery remains *at-least-once*. This is the correct tradeoff for 3.5C (prompt correction: “don't claim exactly once”).

**What 3.5C does NOT do:** No `clientEventId`, no `deduplication window`, no `ingestionId` dedup (batch id is for correlation, not dedup).

---

## 6. Consumer Flow

```
Kafka telemetry.normalized (topic, key=projectId, value=NormalizedTelemetryEvent v1, 12-24p)
  ↓ poll, group telemetry-persistence, fromBeginning:false, at-least-once
NormalizedTelemetryConsumer (infra, MessageHandler)
  ↓ JSON already parsed by KafkaConsumerRunner.decodeMessage (malformed → skipped before handle)
  ↓ validate v === 1
  ↓ validate required normalized fields (eventId, ingestionId, organizationId, projectId, timestamp, ingestedAt, level, message, service)
      → invalid → warn + validation_failure + skip (commit)
  ↓ TelemetryPersistenceService.persist(event)
      → optional tenant re-validation (project belongs to org)
      → repository.create(event) → INSERT ... (unique check)
  ↓ on success or duplicate → success, commit
  ↓ on DB/infra error → error + processing_failure, skip (commit) — no retry/DLQ in 3.5C
```

**Synchronous per message** (no internal queue), `await` normalizer + sink + DB.

**FromBeginning:** `false` (only new normalized events after deploy, consistent with `telemetry-normalizer`).

---

## 7. Failure Behavior

| Class | Example | Detection | Handling (3.5C) | Metric | Log |
|-------|---------|-----------|-----------------|--------|-----|
| **Malformed Kafka message** | `value` null, not JSON, not object | `KafkaConsumerRunner.decodeMessage` returns `undefined` → `handle` not called, or `handle(null)` check | **Skip**, `warn`, `malformed` | `warn` |
| **Unsupported version** | `v !== 1` | `if (event.v !== 1)` | **Skip**, `warn`, `unsupported_version` | `warn` |
| **Invalid normalized payload** | missing `eventId`, `organizationId` not uuid, `level` not in enum, `message` empty | `isValidNormalizedEvent` structural check | **Skip**, `warn`, `invalid_payload` | `warn` |
| **Duplicate idempotent** | `INSERT` throws `23505` on `(project_id,event_id)` | catch `code 23505` | **Success** (idempotent), `debug` `duplicate_skipped`, commit | `debug` |
| **Temporary DB failure** | `supabase` 5xx, `ETIMEDOUT`, `connection` | `catch` non-23505 error from `repository.create` | **Processing failure**, `error` log with `eventId/projectId`, metric `processing_failure`, skip (commit) — no retry/DLQ | `error` |
| **Permanent tenant mismatch** | `project.organizationId !== event.organizationId` | `projectRepo.findByIdAndOrganization` returns null | **Skip** as `invalid_payload` (do not persist cross-tenant) | `warn` |

All paths `return` without rethrowing to `KafkaConsumerRunner`, so `Message handler failed` is **not** triggered for expected skips; only unexpected throws bubble to that generic handler.

---

## 8. Retention Assumptions

- **Telemetry is time-series, not forever:** Assume 30-day hot retention for `telemetry_events` in PostgreSQL (future decision may move to ClickHouse/S3). For 3.5C, no TTL job — just document that retention is **not** implemented, but indexes are ordered `DESC` to make `DELETE WHERE timestamp < now() - interval '30 days'` efficient.

- **No update/delete API yet:** `telemetry_events` is append-only; `updated_at` trigger from `handle_updated_at` will fire on `UPDATE`, but we will not update rows in 3.5C (idempotent `DO NOTHING` does not update).

- **Hard delete safety:** Because `organization_id`/`project_id` are `ON DELETE RESTRICT`, retention must delete telemetry *before* deleting the project/organization. This is intentional to prevent accidental cascade loss (prompt requirement).

---

## 9. Query Patterns (future, not implemented in 3.5C)

Deferred APIs, but indexes are designed for them:

- **Recent project logs:** `SELECT * FROM telemetry_events WHERE organization_id=:o AND project_id=:p AND deleted_at IS NULL ORDER BY timestamp DESC LIMIT 100`
- **Service/level filtered:** `WHERE project_id=:p AND service=:s ORDER BY timestamp DESC`, `WHERE project_id=:p AND level=:l`
- **Idempotency lookup:** `SELECT 1 FROM telemetry_events WHERE project_id=:p AND event_id=:e`
- **No unscoped query:** `SELECT * FROM telemetry_events WHERE project_id=:p` without `organization_id` is forbidden — future repository will always require both.

No `GET /projects/:projectId/logs` in 3.5C (prompt §13).

---

## 10. Security Considerations

- **Never log rawKey/keyHash/passwords:** Normalized event has no `apiKeyId` (dropped) and no `rawKey`; logs contain `eventId/ingestionId/projectId/organizationId/partition/offset` only.
- **Tenant never from payload:** As §4, `attributes` may contain `organizationId` spoof, but persistence uses envelope `organizationId`; normalizer already renamed spoofed keys to `_original_*`.
- **Oversized message:** `RawTelemetryEvent` already capped at ingestion (`message 8192`, `attributes 50×1024`), normalizer truncates again to `4096`/`1024`; DB `message varchar(4096)` enforces final cap at `INSERT` (would throw 22001 if exceeded, but normalizer guarantees it won't).
- **Attribute explosion:** `jsonb` column could still be large (50×1024 ≈ 50KB), but within `toast` limits; no GIN index in 3.5C to prevent bloat.
- **Correlation:** `eventId`/`ingestionId` in every log line for tracing from HTTP `202` through `telemetry.raw` through `telemetry.normalized` to DB.

---

## 11. Testing Strategy

**Unit — Persistence Service**

- Valid event persisted (tenant IDs preserved, level/message/service/attributes preserved, `created_at` set)
- Duplicate `(project_id,event_id)` treated idempotently (second `create` returns `alreadyPersisted` not throw, or service catches `23505` and returns success)
- Repository failure propagates as `processing_failure` (non-23505 error rethrown)
- Invalid tenant/project relationship rejected (if service checks `project.organizationId` mismatch → `Forbidden`/`NotFound` → consumer will skip)
- Attributes preserved, no rawKey

**Unit — Repository**

- `create` with scoped `organizationId, projectId`
- `findByProjectAndEventId` returns only when both match
- `create` duplicate returns `23505` → service handles
- `listByProject` (if implemented for future) scoped
- No `findById(id)` without tenant

**Unit — Consumer**

- Valid `v1` normalized event → `persistenceService.persist` called with correct `organizationId/projectId/eventId`
- Malformed JSON (`handle(null)`) → warn + skip, no persist
- Unsupported `v=2` → warn + skip
- Invalid normalized (missing `eventId`) → warn + skip
- Persistence success → `success` metric, no throw
- Duplicate → success (idempotent) — `repository.create` throws `23505`, service returns `alreadyPersisted`, consumer treats as success
- DB failure → `error` log + `processing_failure`, skip (commit) — not rethrow to `Message handler failed`
- Consumer never leaks `rawKey`/`keyHash` in logs

**E2E — `POST /ingest → telemetry.raw → normalizer → telemetry.normalized → persistence`**

- Full chain: `POST /ingest/logs` with valid `x-api-key` → `telemetry.raw` (key=projectId) → `RawTelemetryConsumer` → `telemetry.normalized` (key=projectId) → `NormalizedTelemetryConsumer` → `telemetry_events` row appears with correct `organizationId/projectId/eventId/ingestionId/level/service/message/attributes`
- Raw API key never stored in DB (`telemetry_events` has no `apiKeyId`)
- Cross-tenant spoof: `attributes: {organizationId: 'attacker'}` → persisted row still has `attacker` renamed to `_original_organizationId`, tenant is the key's tenant
- Duplicate `eventId` does not create two rows (second POST with same `eventId` replays same raw → normalized → second insert is duplicate → still 1 row)
- Note: Since `eventId` is server-generated per ingest, true duplicate requires replaying the same `RawTelemetryEvent` (same `eventId`) via direct `telemetry.normalized` publish in test, not via second HTTP POST (which generates new `eventId`). E2E will test duplicate by directly publishing same `NormalizedTelemetryEvent` twice to `telemetry.normalized` and verifying only one row.

---

## 12. Explicitly Deferred Functionality

- **No DLQ / retry / exactly-once / manual offset** — remains `log-and-skip`, `auto-commit`, `at-least-once` per ADR-0001 (future ADR-0007)
- **No Redis dedup** — DB `UNIQUE` is sufficient
- **No Prometheus metrics** — only Pino counters (`consumed/success/failure/validationFailure`) in 3.5C; Prometheus `telemetry_persisted_total` deferred to 3.5D/hardening
- **No query API** (`GET /logs`, `GET /telemetry`) — Phase 4
- **No retention job** — no `DELETE WHERE timestamp < cutoff`
- **No `apiKeyId` persistence** — intentionally dropped (no concrete requirement)
- **No `updated_at` updates** — telemetry is immutable, trigger is no-op
- **No `deleted_at` on telemetry_events** — append-only, hard retention only

---

## 13. Decisions Made / Deferred / Risks

**Made:** Append-only `telemetry_events` with `UNIQUE(project_id,event_id)`, `ON DELETE RESTRICT`, 4 indexes for observability queries, `jsonb` attributes, consumer group `telemetry-persistence`, `fromBeginning:false`, `projectId` key preserved, DB idempotency via `23505` catch, tenant from envelope only.

**Deferred:** Delivery semantics (ADR-0001), `clientEventId`, `apiKeyId` persistence, `updated_at` use, `deleted_at`, GIN on `attributes`, `trace_id` index, `ingestionId` dedup, Prometheus.

**Risks:** Silent data loss if `v` bump is deployed before consumer (all `v=2` dropped) — mitigated by `unsupported_version` warn + alert; hot partition on single `projectId` spamming — mitigated by per-project rate limiting in 3.5D.

**No new ADR required for 3.5C** (prompt: `Do NOT create an ADR unless changing an existing decision`). Idempotency via `UNIQUE` does not change ADR-0001 (still at-least-once, just makes persistence idempotent).

**No code, no tables, no topics, no consumers were created — only this document.**
