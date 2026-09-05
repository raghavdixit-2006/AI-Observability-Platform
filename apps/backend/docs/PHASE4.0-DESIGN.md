# Phase 4.0 — Telemetry Query API — Design

> **Status:** DESIGN BEFORE CODE — Phase 4.0 exposes persisted `telemetry_events` via `GET /organizations/:orgId/projects/:projectId/logs`. No frontend, no AI, no caching.
> Parent: `docs/PHASE3.5C-DESIGN.md` (`telemetry_events` table, `UNIQUE(project_id,event_id)`), `docs/PHASE3.5B-DESIGN.md` (`NormalizedTelemetryEvent` v1), `docs/PHASE3-IDENTITY-ARCHITECTURE.md` (tenant isolation, `ProjectScopeGuard`).

---

## 1. Objective

Expose **persisted normalized telemetry** (`public.telemetry_events` from Phase 3.5C) through a secure, production-appropriate REST API, preserving the invariant `organization_id + project_id` on every query. Provide bounded, cursor-paginated, filterable reads for future UI/AI without introducing raw Kafka, API keys, or internal metadata leakage.

## 2. API endpoint

```
GET /api/v1/organizations/:orgId/projects/:projectId/logs
```

- **No** global `GET /api/v1/projects/:projectId/logs` (violates tenant isolation, see §12).
- **No** `GET /telemetry` / `GET /events` unscoped.
- Route lives under `src/telemetry/presentation/` (new `TelemetryQueryController`), not under `src/projects/` to keep `projects` focused on project CRUD.
- Module `TelemetryModule` already exists (from 3.5B); query controller/service will be added there, reusing existing `JwtAuthGuard`/`OrgMembershipGuard`/`ProjectScopeGuard`/`RolesGuard`.

## 3. Authentication/authorization flow

```
Request → JwtAuthGuard (Bearer <jwt> → verify kid + tv → request.user)
        → OrgMembershipGuard (:orgId + userId → memberRepo.findByOrgAndUser → 403 if null → request.organization={orgId,role})
        → ProjectScopeGuard (:projectId + orgId → projectRepo.findByIdAndOrganization → 403 if not in org → request.project={projectId,orgId})
        → RolesGuard (@Roles('VIEWER') → ROLE_HIERARCHY[role] >= VIEWER)
        → TelemetryQueryController
        → TelemetryQueryService (receives orgId,projectId,userId — never from query/body)
        → TelemetryEventRepository.findMany(orgId, projectId, query)
```

- **Required role:** `VIEWER` and above (hierarchy `OWNER 4 > ADMIN 3 > MEMBER 2 > VIEWER 1`). No new roles. `MEMBER` can read per prompt.
- **No `ApiKeyGuard` on this route** — this is a control-plane read; ingestion's `ApiKeyGuard` remains only on `POST /ingest/logs`.
- `organizationId`/`projectId` never from query/body — they come from `request.organization`/`request.project` (already verified). Any `?organizationId=` query param is rejected as unknown field (whitelist).

## 4. Query parameters

| Param | Type | Required | Validation | Semantics |
|-------|------|----------|------------|-----------|
| `from` | `ISO-8601` | optional | `@IsOptional() @IsISO8601()` | Inclusive lower bound on `timestamp` |
| `to` | `ISO-8601` | optional | same | Exclusive upper bound on `timestamp` |
| `level` | `debug|info|warn|error|fatal` | optional | `@IsOptional() @IsIn([...PROJECT_STATUSES])` case-insensitive via `@Transform(lowercase)` | Exact match on `level` |
| `service` | `string 1-64` | optional | `@MaxLength(64)`, trimmed | Case-insensitive `ILIKE` (actually `LOWER(service)=LOWER(:service)` to use `project_service_timestamp` index with `lower()`?) For 4.0 we use `ilike` via `LOWER(service)=LOWER(:service)` for exact service, not substring. |
| `traceId` | `string 1-128` | optional | `@MaxLength(128)` | Exact match |
| `spanId` | `string 1-128` | optional | `@MaxLength(128)` | Exact match |
| `search` | `string 1-256` | optional | `@MaxLength(256)` | Case-insensitive substring on `message` OR `service` via `ILIKE '%search%'` (simple, per prompt; no `tsvector`) |
| `cursor` | `base64url JSON` | optional | `@IsOptional() @IsBase64()` + custom decode | Opaque cursor `{timestamp, id}` |
| `limit` | `int` | optional | `@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100)` default `50` | Bounded result size |

All params are **query** (`@Query()`), not body. Unknown query keys rejected by `forbidNonWhitelisted`.

## 5. Pagination design

- **Cursor-based, not OFFSET.** Deterministic ordering `timestamp DESC, id DESC` (see §6) guarantees stable pagination without `COUNT(*)`.
- **Cursor shape (internal, opaque to client):** `base64url(JSON.stringify({timestamp: string, id: string}))` where `timestamp` is `ISO-8601` of last row's `timestamp`, `id` is last row's `id` (UUID). Example: `eyJ0aW1lc3RhbXAiOiIyMDI1LTAxLTAxVDAwOjAwOjAwLjAwMFoiLCJpZCI6Ii4uLiJ9`
- **Encode/decode:** `Buffer.from(JSON.stringify(cursor)).toString('base64url')` / `JSON.parse(Buffer.from(cursor,'base64url').toString())`. Validate both fields are present and `timestamp` is `ISO8601`, `id` is `UUID v4`; on invalid → `400 Bad Request` (do not leak DB error).
- **Next page predicate:** `WHERE (timestamp < :cursorTimestamp) OR (timestamp = :cursorTimestamp AND id < :cursorId)` (for `DESC` order, `<` is next page). Combined with `ORDER BY timestamp DESC, id DESC LIMIT :limit+1` — fetch `limit+1` rows, if `>limit` then pop last and encode `nextCursor` from last returned row, else `nextCursor: null`.
- **No `COUNT(*)`** — we do not know total pages, only `nextCursor`.
- **First page:** no `cursor` → no cursor predicate, just `ORDER BY ... LIMIT`.

## 6. Sorting semantics

- **Fixed:** `ORDER BY timestamp DESC, id DESC`. `timestamp` is the normalized event time (client `timestamp` or `ingestedAt` fallback, per 3.5B), `id` is surrogate PK (tie-breaker for same `timestamp`).
- **No client-supplied `sort` param in 4.0** — deterministic and uses `project_timestamp` index efficiently.
- **Stable:** Cursor encodes the sort keys, so pagination is stable even as new events arrive (newer `timestamp` will be before cursor).

## 7. Time-range semantics

- **Types:** `from` inclusive (`timestamp >= :from`), `to` exclusive (`timestamp < :to`).
- **Defaults:**
  - Both omitted → `to = now()`, `from = now() - 24h`
  - Only `from` → `to = now()`
  - Only `to` → `from = to - 24h` (bounded lookback, not unbounded from epoch)
- **Validation:** `from < to` else `400`; both must be valid `ISO8601`, else `400`.
- **Maximum window:** `30 days` (`to - from ≤ 30d`), else `400`. Prevents unbounded `WHERE timestamp >= '1970'` full scan. Documented in API docs; chosen because existing `telemetry_events` retention assumed 30d (per 3.5C design) and matches prompt recommendation.
- **DB:** `WHERE timestamp >= :from AND timestamp < :to` uses `project_timestamp` indexes.

## 8. Search semantics

- **Field:** `search` case-insensitive substring on `message` *or* `service`.
- **Implementation:** `WHERE (message ILIKE '%' || :search || '%' OR service ILIKE '%' || :search || '%')` — simple, per prompt `ILIKE` acceptable; no `GIN`/`tsvector`.
- **Length:** `1-256` chars, trimmed; empty after trim → ignored.
- **No regex, no full-text ranking** — deferred.
- **Performance note:** `ILIKE '%...%'` cannot use B-tree index; acceptable for 4.0 bounded by time range + limit, but will be slow on large projects → document as intentionally simple, future trigram `pg_trgm` if needed (see §15).

## 9. Response DTO

**Per-event DTO (exposed fields only — from `TelemetryEvent`, not raw):**

```ts
class TelemetryEventDto {
  id: string;           // uuid (surrogate, for cursor tie-breaker, not eventId)
  eventId: string;      // uuid (idempotency key)
  ingestionId: string;  // uuid (batch)
  timestamp: string;    // ISO8601 (normalized)
  ingestedAt: string;   // ISO8601
  level: 'debug'|'info'|'warn'|'error'|'fatal';
  message: string;      // varchar(4096), already sanitized
  service: string;      // canonical
  traceId: string | null;
  spanId: string | null;
  attributes: Record<string, unknown>; // jsonb, {} default
}
```

**Not exposed:** `organizationId`, `projectId` (route already implies), `apiKeyId`, `keyHash`, `createdAt` (internal), `deletedAt` (no soft-delete).

**Envelope:**

```ts
class QueryLogsResponseDto {
  data: TelemetryEventDto[];
  nextCursor: string | null; // base64url or null
}
```

Returned via `TransformInterceptor` as `{success:true, data:{data:[...], nextCursor}, message:''}`. No `totalCount`.

## 10. Repository contract

```ts
export interface TelemetryEventRepository {
  create(data: CreateTelemetryEventData): Promise<TelemetryEvent>;
  findByProjectAndEventId(projectId, eventId, organizationId): Promise<TelemetryEvent|null>;
  findMany(
    organizationId: string,
    projectId: string,
    query: {
      from: Date;
      to: Date;
      level?: string;
      service?: string;
      traceId?: string;
      spanId?: string;
      search?: string;
      cursor?: { timestamp: string; id: string };
      limit: number;
    }
  ): Promise<TelemetryEvent[]>;
}
```

- **Every method requires `organizationId, projectId`** — no `findById(id)` alone.
- **Implementation:** Supabase `from('telemetry_events').select('*').eq('organization_id', orgId).eq('project_id', projectId).gte('timestamp', from.toISOString()).lt('timestamp', to.toISOString()).order('timestamp',{ascending:false}).order('id',{ascending:false}).limit(limit+1)` plus optional `.eq('level')`, `ilike` for service/message, `.eq('trace_id')`, `.eq('span_id')`, and cursor `or` via `or(timestamp.lt.cursorTimestamp, and(timestamp.eq.cursorTimestamp, id.lt.cursorId))` — implemented as raw `or` filter string or two `lt` with `or`.
- **Mapping:** `TelemtryRow → TelemetryEvent` (dates, `attributes` default).
- **No in-memory filtering** — all `WHERE` in DB.

## 11. PostgreSQL query strategy

- **Existing indexes (from 3.5C) are sufficient for 4.0:**
  - `(project_id, timestamp DESC)` — covers `WHERE project_id=:p AND timestamp BETWEEN` + `ORDER BY`
  - `(organization_id, project_id, timestamp DESC)` — covers org+project scoped (redundant with previous but helps `EXPLAIN` choose)
  - `(project_id, service, timestamp DESC)` — for `service` filter (uses `lower(service)`? In 4.0 we will use `ilike` on `service` via `LOWER(service)=LOWER(:s)` which **won't** use the index without `lower` index; we accept sequential scan for now, document as future `lower(service)` index)
  - `(project_id, level, timestamp DESC)` — for `level` exact match
  - `UNIQUE (project_id, event_id)` — for idempotency, also covers `findByProjectAndEventId`

- **No new migration for 4.0.** The `ILIKE '%search%'` on `message` cannot use B-tree; that is intentional simple per prompt. Future `pg_trgm` `GIN (message gin_trgm_ops)` would be added only if `search` latency exceeds threshold.

- **No `COUNT(*)`**, `LIMIT` bounded `50/100`, `timestamp` range bounded `30d` → keeps `EXPLAIN` cost low.

## 12. Tenant-isolation guarantees

- **Controller:** `GET /organizations/:orgId/projects/:projectId/logs` — `OrgMembershipGuard` verifies `user ∈ org`, `ProjectScopeGuard` verifies `project.organization_id == orgId` (hard invariant). No `?orgId` query param trusted.
- **Service:** receives `orgId, projectId` from `request.organization`/`request.project` (verified), not from `query`.
- **Repository:** `WHERE organization_id=:orgId AND project_id=:projectId` on **every** query. No `findByProjectId` alone exists.
- **Cross-tenant test:** `Alice ∈ Org A` → `GET /organizations/:orgA/projects/:projectB/logs` where `projectB ∈ Org B` → `ProjectScopeGuard` returns `403 Forbidden` (does not leak 404 existence per existing auth design).
- **No `organizationId`/`projectId` in DTO** — they are not echoed back per §9, but even if they were, they would be from DB, not client.

## 13. Validation/error behavior

- **Global `ValidationPipe`**: `whitelist:true, forbidNonWhitelisted:true, transform:true` — unknown query keys → `400`
- **DTO validation:** `IsISO8601` for `from/to`, `IsIn(levels)` for `level` (with `Transform(lowercase)`), `MaxLength` for `service/traceId/spanId/search`, `IsInt 1-100` for `limit`, custom `IsBase64Url` for `cursor` (decode + `IsUUID` + `IsISO8601`)
- **Time logic:** `from >= to` → `400 {from/to}`, `range >30d` → `400 {max window}`, `invalid cursor` → `400` (do not leak DB error)
- **Error envelope:** via `AllExceptionsFilter` → `{success:false, data:null, message, error}`; DB errors never leak (`Pino` logs `error.message` server-only).

## 14. Security considerations

- **No `apiKeyId`/`keyHash`/`rawKey` in response** — `TelemetryEvent` has no `apiKeyId`; `TelemetryEventDto` excludes it.
- **No `organizationId`/`projectId` in response body** — route already scopes, but even if added later, it would be from verified context, not client.
- **Pino redact** already covers `authorization, x-api-key`; query logs will log `projectId/orgId` but not `search` if sensitive? `search` is logged as `debug` only, not `info`.
- **Tenant never from body/query `organizationId`** — only from `request.organization` (verified). Any `?organizationId=` in query is rejected as unknown field.
- **No RLS** — still application-level `WHERE org/project` (per 3.5C), not DB RLS.

## 15. Performance considerations

- **Bounded:** `limit 1-100 default 50`, `window ≤30d`, cursor pagination (no `OFFSET`), `ORDER BY timestamp, id` uses existing indexes
- **DB-side filtering:** all `WHERE` in Supabase query, no in-memory filtering
- **No `COUNT`**, no `SELECT *` without limit
- **No caching** (Redis exists but caching deferred per prompt)
- **No Elasticsearch/ClickHouse** in 4.0 — Supabase `telemetry_events` with B-tree indexes is sufficient for thousands/sec with bounded window; future optimization (materialized views, `pg_trgm`, ClickHouse) deferred

## 16. Testing strategy

- **Unit — query validation:** `from/to` valid/invalid ISO, `from>=to`, `>30d`, default 24h, `level` valid/invalid, `service` case-insensitive, `limit` 1-100, `cursor` encode/decode roundtrip, invalid cursor 400, `search` length
- **Unit — pagination:** ordering `timestamp DESC, id DESC`, cursor `<` logic, `limit+1` → `nextCursor`, stable ordering with same timestamp
- **Unit — repository scoping:** `findMany` always includes `organization_id` + `project_id`, `search` adds `ILIKE`, never `findByProjectId` alone
- **Unit — response mapping:** `TelemetryEvent` → `TelemetryEventDto` excludes `organizationId/projectId/apiKeyId`, preserves null `traceId/spanId`, `attributes` default
- **E2E:** `VIEWER/ADMIN/OWNER/MEMBER` can query `200`, non-member `403`, cross-org `403`, `filters` (level/service/traceId/spanId/search/time) work, `pagination` across 2 pages with cursor, `empty` `200 {data:[], nextCursor:null}`, `invalid query` `400`, `no apiKeyId` in response, `scoped` (Org A project B data not visible from Org A project A query)
- **Hermetic:** in-memory `SupabaseTelemetryEventRepository` stub for `findMany` (like existing `test/*`), no real DB; `POST /ingest → telemetry_events` is tested via `TelemetryPersistenceService` unit, not via API in this phase

## 17. Explicitly deferred functionality

- **No frontend, dashboard, charts**
- **No `GET /projects/:projectId/logs` global route**
- **No `from`/`to` unbounded or `>30d`**
- **No `ORDER BY` client param, no `COUNT`**
- **No Redis caching, Prometheus, `pg_trgm` GIN, `tsvector`**
- **No anomaly detection, AI, incidents, alerts, `telemetry.query` analytics**
- **No `DELETE /logs` retention job, no `updated_at` mutation**
- **No `attributes` GIN, no `trace_id` separate index beyond `project_id,level,timestamp`**
- **No `ApiKeyGuard` on this route** — only `JwtAuthGuard` + org/project guards

