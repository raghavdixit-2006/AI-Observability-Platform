# Phase 4.4 — Anomaly Persistence — Design

> Parent: `PHASE4.2-DESIGN.md` (deterministic detector), `PHASE4.3-DESIGN.md` (explanation).  
> **Principle:** Detector remains authoritative; persistence makes deterministic anomaly facts durable and queryable without brute-force scan; AI never creates anomalies.

---

## 1. Problem Statement

Phase 4.2/4.3 detect anomalies at query time and reconstruct them via 30-day brute-force hash scan (`projectId:timestamp:metric:direction` → sha256). This works but is wasteful: every `GET /anomalies` and `GET /anomalies/:id/explanation` re-aggregates 37 days of buckets and recomputes hashes. Historical anomalies are not durable; if telemetry ages or is queried outside the scan window, explanation 404s. We need durable storage for deterministic facts so list and explanation become indexed lookups.

## 2. Scope

- `public.anomalies` table storing ONLY deterministic anomaly facts from Phase 4.2
- Repository port with tenant-scoped CRUD (create idempotent, findByAnomalyId, listByProject with filters/pagination)
- Refactor detector into single authoritative pure function reused by both detection and persistence
- Persistence service `detectAndPersist` callable by application code (no Kafka/Redis/cron yet)
- `GET /anomalies` migrated from on-the-fly detection to persisted list query
- `GET /anomalies/:anomalyId/explanation` migrated from brute-force reconstruction to repository lookup
- Idempotent handling via `UNIQUE(project_id, anomaly_id)` and PostgreSQL 23505

## 3. Non-Goals

- No AI explanation persistence (explicitly deferred; explanation endpoint still generates on demand via provider)
- No anomaly status workflow, acknowledgment, alerting, incident management
- No ML, embeddings, vector DB, RAG, autonomous remediation
- No Redis caching, no Kafka anomaly events, no background scheduler/cron/BullMQ
- No Prometheus, no distributed tracing
- No massive backfill job (only newly detected anomalies are persisted; historical anomalies before 4.4 remain not backfilled, documented)

## 4. Anomaly Persistence Architecture

```
telemetry_events
      ↓
TelemetryAnomalyService (pure detector) — same bucket/baseline/zScore/severity logic as 4.2
      ↓
AnomalyPersistenceService.detectAndPersist(orgId, projectId, from, to)
      ↓
AnomalyRepository.create(...) — idempotent via 23505
      ↓
public.anomalies
      ↓
GET /anomalies (list)  →  AnomalyRepository.listByProject (tenant-scoped, filtered, cursor paginated)
GET /anomalies/:id/explanation → AnomalyRepository.findByAnomalyId (tenant-scoped) + context + AI
```

- Detection stays in `TelemetryAnomalyService` but extracted to pure helper `detectAnomaliesFromBucketStats` so persistence and list can reuse without duplication
- No new microservice; `AnomalyPersistenceService` lives in `src/telemetry/application/`
- Supabase remains sole source of truth; no materialized views

## 5. Schema

`public.anomalies` (`20260906000001_create_anomalies.sql`):

- `id uuid PK default gen_random_uuid()`
- `organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT`
- `project_id uuid NOT NULL REFERENCES projects(id) ON DELETE RESTRICT`
- `anomaly_id varchar(64) NOT NULL CHECK ~ '^[a-f0-9]{64}$'` — deterministic sha256 hex
- `timestamp timestamptz NOT NULL` — bucket start
- `metric varchar(32) CHECK (log_volume, error_rate)`
- `value double precision NOT NULL`
- `baseline_mean double precision NOT NULL`
- `baseline_stddev double precision NOT NULL`
- `z_score double precision NOT NULL`
- `direction varchar(16) CHECK (spike, drop)`
- `severity varchar(16) CHECK (medium, high, critical)`
- `reason varchar(512) NOT NULL`
- `created_at timestamptz DEFAULT now()`

Constraints:
- `UNIQUE(project_id, anomaly_id)` — tenant-scoped idempotency, not global
- `anomaly_id` 64 lowercase hex, `metric/direction/severity` enums

## 6. Indexes

- `(organization_id, project_id, timestamp DESC)` — list default sort, window queries
- `(project_id, severity, timestamp DESC)` — severity filter
- `(project_id, metric, timestamp DESC)` — metric filter
- `UNIQUE(project_id, anomaly_id)` already indexes lookup for explanation

No excessive indexes; service breakdown and timeline still use telemetry_events indexes.

## 7. Tenant Isolation

- Every repository method requires `organizationId, projectId`
- `create`: inserts with both, enforces FK
- `findByAnomalyId(organizationId, projectId, anomalyId)`: `.eq('organization_id', org).eq('project_id', proj).eq('anomaly_id', id).maybeSingle()` — never `project_id` alone, never global anomalyId
- `listByProject(organizationId, projectId, filters)`: same WHERE org+project plus timestamp window, metric, severity, direction, cursor
- Controller uses same guard chain as 4.2: `JwtAuthGuard → OrgMembershipGuard → ProjectScopeGuard → RolesGuard` VIEWER+; `anomalyId` never trusted from client beyond lookup

## 8. Uniqueness / Idempotency

- Application: `AnomalyPersistenceService` may call `create` with same anomaly twice (e.g., overlapping detect windows). Repository `create` catches `code 23505` or `duplicate` message and treats as idempotent — returns existing row via `findByAnomalyId` or returns `persisted:false, duplicate:true`
- Database: `UNIQUE(project_id, anomaly_id)` is final protection; no check-then-insert race
- Tests verify second persistence of same `projectId:anomalyId` yields one row

## 9. Detector Ownership

- Single authoritative implementation remains `src/telemetry/application/anomaly-utils.ts` + `TelemetryAnomalyService` pure functions (`calculateMean`, `calculateStdDev`, `calculateZScore`, `getSeverity`, `generateAnomalyId`, `generateReason`, `getDirection`, `selectBucketInterval`, `getBucketIntervalAndStep`)
- `TelemetryAnomalyService.getAnomalies` is refactored to expose `detectAnomaliesFromStats` helper so `AnomalyPersistenceService` can reuse without duplicating zScore/threshold logic
- Persistence service does NOT reimplement thresholds; it calls detector

## 10. Persistence Flow

`AnomalyPersistenceService.detectAndPersist(organizationId, projectId, from, to)`:

1. Validate `from/to` same as 4.2 (inclusive/exclusive, 30d max, ISO)
2. Call `TelemetryAnomalyService.getAnomalies` to get deterministic anomalies for window
3. For each anomaly, call `AnomalyRepository.create` with full fields (org/project/anomalyId/timestamp/metric/value/baselineMean/baselineStdDev/zScore/direction/severity/reason)
4. On 23505, treat as duplicate and fetch existing
5. Return `{persisted: Anomaly[], duplicates: number}`

- No public `POST /anomalies` — only detector creates records; no client-supplied severity/zScore
- For now, persistence is on-demand: `GET /anomalies` will call `detectAndPersist` internally for the requested window before listing, ensuring newly detected anomalies become durable without background job. Future scheduler will call same service.

## 11. List API

```
GET /api/v1/organizations/:orgId/projects/:projectId/anomalies
```

Auth: same as 4.2 — `JwtAuthGuard→OrgMembershipGuard→ProjectScopeGuard→RolesGuard` VIEWER+

Query:

- `from?, to?` ISO8601, same semantics as 4.2 (defaults now-24h, max 30d, from inclusive/to exclusive)
- `metric?` `log_volume|error_rate`
- `severity?` `medium|high|critical`
- `direction?` `spike|drop`
- `limit?` default 50, max 100
- `cursor?` opaque base64url `{timestamp,id}`

Implementation: `AnomalyQueryService` (renamed) calls `AnomalyPersistenceService.detectAndPersist` for window then `AnomalyRepository.listByProject` with filters. Alternatively, list directly from repo after ensuring persistence; for v1 we do detectAndPersist then list to guarantee persistence.

## 12. Pagination

- Sort `timestamp DESC, id DESC` — same as telemetry logs
- Cursor: base64url JSON `{timestamp: ISO, id: uuid}` of last item
- `WHERE (timestamp < cursor.timestamp) OR (timestamp = cursor.timestamp AND id < cursor.id)` for DESC
- `limit + 1` fetch to determine `nextCursor` (null if no more)
- No COUNT

## 13. Phase 4.3 Integration

Before:

```
anomalyId → brute-force 30d scan (≈3112 hashes + 3 RPCs) → verify → context → AI
```

After:

```
anomalyId → AnomalyRepository.findByAnomalyId(org, proj, anomalyId) → 404 if not found → use persisted anomaly facts → context (previous/next bucket via analytics repo + sample logs) → AI
```

- Removes thousands of hashes and 37-day bucket fetches per explanation
- Changes from O(N) scan to indexed lookup `WHERE project_id = ? AND anomaly_id = ?`
- Explanation tests updated to seed persisted anomaly via `detectAndPersist` or direct `AnomalyRepository.create` instead of relying on brute force

## 14. What Is Intentionally NOT Implemented

- AI explanation persistence (still generated on demand)
- Anomaly status (acknowledged/resolved) workflow
- Historical backfill: anomalies before 4.4 are not automatically backfilled; only windows queried after 4.4 are persisted. Documented as known limitation.
- No Redis, Kafka, cron, BullMQ, Prometheus, vector DB

## 15. Testing Strategy

- Unit: anomaly repository (tenant scoping, duplicate 23505, findByAnomalyId cross-tenant returns null, list filters, cursor pagination, sorting)
- Unit: persistence service (detect→persist, duplicate idempotent, no client-supplied facts)
- Unit: detector reuse (still same thresholds)
- E2E: list (default window, custom, 30d, >30d 400, from==to 400, invalid ISO 400, malformed UUID 400, cross-org 403, VIEWER/MEMBER/ADMIN/OWNER 200, filters metric/severity/direction, pagination, tenant isolation)
- E2E: explanation regression (persisted anomaly + valid context → 200, nonexistent 404, cross-project 404, malformed id 400, provider failure 503, authoritative fields from DB not AI)
- Mock AI provider, mock analytics repo as before

## 16. Known Limitations

- Historical anomalies before 4.4 not backfilled
- Explanation still requires bounded context fetch (100 logs) per request
- No caching for list or explanation
- Persistence is synchronous on list path; future background detection will be more efficient

## 17. Future Improvements

- Background scheduler calling `detectAndPersist` every hour
- Persist explanations with TTL
- Backfill job for last 30 days on migration
- Anomaly acknowledgment/status

---

> AI explanations are not persisted in Phase 4.4. Only deterministic anomaly facts are stored.
