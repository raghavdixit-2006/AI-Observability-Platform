# Phase 3.5A — Ingestion Contract + Kafka Producer Bridge — Design

> **Scope:** Only the ingestion boundary. No telemetry processing, AI, incidents, collectors, rate limiting.

## 1. HTTP Contract vs Kafka Contract (decoupled)

### 1.1 HTTP DTO `POST /api/v1/ingest/logs`
Strict, validated by global `ValidationPipe` (`whitelist:true, forbidNonWhitelisted:true`).

```ts
class IngestLogDto {
  @IsISO8601() @IsOptional()
  timestamp?: string; // client event time, optional — if absent, server uses ingestedAt

  @IsIn(['debug','info','warn','error','fatal']) 
  level: string;

  @IsString() @MaxLength(8192)
  message: string;

  @IsOptional() @IsString() @MaxLength(128)
  service?: string; // e.g. "api", "worker"

  @IsOptional() @IsString() @MaxLength(64)
  traceId?: string;

  @IsOptional() @IsString() @MaxLength(64)
  spanId?: string;

  @IsOptional() @IsObject()
  attributes?: Record<string, unknown>; // up to 50 keys, filtered in service
}

class IngestLogsRequestDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({each:true}) @Type(() => IngestLogDto)
  logs: IngestLogDto[];
}
```

- `logs` is a **batch** (1–100) to amortize Kafka produce. Max payload ~1MB enforced via service check.
- `service`, `traceId`, `attributes` are optional but preserved if present — needed for future correlation.
- **Reject unknown fields** — prevents client smuggling `organizationId`, `projectId`, `apiKeyId`.

### 1.2 Kafka event `telemetry.raw` (v1)
Generated server-side, never trusts client `org/project`. Persisted for entire pipeline (normalizer → AI).

```ts
interface RawTelemetryEvent {
  // Identity — server-generated, survives pipeline (future dedup key)
  eventId: string;        // uuid v4, one per log entry
  ingestionId: string;    // uuid v4, one per HTTP request (batch grouping)

  // Ownership — from validated ApiKeyGuard (NEVER from client body)
  organizationId: string; // uuid
  projectId: string;      // uuid
  apiKeyId: string;       // uuid

  // Timing — both client and server
  timestamp: string;      // ISO8601 — client timestamp if provided, else ingestedAt
  ingestedAt: string;     // ISO8601 — server ingestion time (Date().toISOString())
  receivedAt: string;     // alias of ingestedAt for clarity (kept for OTel compat)

  // Source
  source: {
    ip?: string;
    service?: string;     // from DTO.service or "unknown"
    collector?: string;   // future: "sdk", "otel", "docker" — now "api"
  };

  // Payload — original DTO fields, normalized
  payload: {
    level: string;
    message: string;
    traceId?: string;
    spanId?: string;
    attributes?: Record<string, unknown>;
  };

  // Envelope version — for future breaking changes
  v: 1;
}
```

- One Kafka message **per log entry** (batch HTTP → N Kafka messages) — preserves per-event `eventId` and allows per-event ordering by `projectId` key.
- `ingestionId` groups the batch for observability; `eventId` is the dedup key.
- `organizationId` + `projectId` are denormalized for cheap partitioning/filtering without join.

## 2. Flow

```
Collector → POST /api/v1/ingest/logs {logs:[...]} + x-api-key: ak_... 
  → ApiKeyGuard (prefix→HMAC → projectId/orgId/apiKeyId, 401/403) 
  → IngestionController (strip org/project from body, validate DTO) 
  → IngestionService.ingest({apiKeyId,projectId,organizationId, logs, ip}) 
    → for each log: build RawTelemetryEvent (uuid eventId, ingestionId, ingestedAt)
    → MessagePublisher.publish({topic: 'telemetry.raw', key: projectId, payload: RawTelemetryEvent})
  → 202 { ingestionId, ingested: N }  // never claim downstream success
```

- **Auth:** `ApiKeyGuard` only, provides minimal `{apiKeyId, projectId, organizationId}`. `JwtAuthGuard` is **not** used on this route.
- **Kafka:** Behind `MessagePublisher` port (`src/messaging/message-publisher.port.ts`), topic `telemetry.raw`, key `projectId` (ensures per-project ordering, per ADR-0001 `DefaultPartitioner`). No raw key in headers/payload.
- **Response:** `202 Accepted, never 200 claiming AI done` — body `{ingestionId: uuid, ingested: number}`; per-event `eventIds` not returned to keep response small (batch `ingestionId` is enough for tracing).

## 3. Ambiguities & ADR Status

**No new ADR for 3.5A.** ADR-0001 explicitly defers delivery semantics (idempotence, retry/DLQ, ordering, dedup) until telemetry contracts are finalized. 3.5A **is** the first telemetry contract (`telemetry.raw`), but we **do not** invent guarantees:

- Producer is `non-idempotent, DefaultPartitioner, bounded retries (5/300-5000ms)` — as per `src/infrastructure/kafka/kafka.providers.ts` and ADR-0001.
- `eventId` is server-generated; **client-provided idempotency key** (e.g. `clientEventId`) is **not** supported in v1 — if needed later, it will be an explicit ADR (would affect dedup via `eventId` vs `clientEventId` and require `projectId+eventId` uniqueness).
- `timestamp` vs `ingestedAt` — we preserve both; no clock-skew correction in v1; future normalizer may add `normalizedTimestamp`.
- Max batch 100, max message 1MB — chosen to stay under Kafka `max.message.bytes` default (1MB) and avoid OOM; if collector needs larger batches, it will be a new ADR (affects consumer batching).
- No `traceId` validation beyond string length; future OTel correlation may define stricter format — not an ADR now.

**If any of the above later needs a guarantee (exactly-once, DLQ, per-event ordering beyond `projectId` key, dedup on `eventId`), a new ADR must be proposed — do not silently promote log-and-skip to retry/DLQ.**

## 4. What 3.5A explicitly does NOT do

- No `ApiKeyGuard` Redis cache change (reuses existing prefix cache)
- No `lastUsed` debouncing change (reuses `api-keys` service's fire-and-forget `updateLastUsed`)
- No rate limiting, no pagination, no collectors, no `telemetry.normalized`, no consumer
- No `x-api-key` → `apiKeyId` caching beyond existing `api_keys` prefix cache
- No raw key in Kafka headers/payload, no `organizationId` from body

## 5. Tests required (3.5A)

- valid key → 202 + `ingestionId` + `ingested` + Kafka `topic=telemetry.raw`, `key=projectId`, payload has `eventId, ingestionId, organizationId, projectId, apiKeyId, ingestedAt`, no raw key
- invalid key → 401
- revoked → 403
- expired → 403
- cross-tenant → 403 (key for project A cannot ingest via project B context — but since context *is* the key, this is really “key is scoped, so using it always ingests to its own project” — test that body cannot override)
- body `organizationId/projectId/apiKeyId` smuggling → 400 (whitelist)
- unknown field `foo` → 400
- empty batch / >100 → 400
- publisher failure → 500 (or 503) without `ingested` count, no false success
- `raw API key never appears in Kafka payload`

