# Phase 4.1 — Telemetry Analytics / Overview API — Design

> **Status:** DESIGN BEFORE CODE — Phase 4.1 provides aggregated `telemetry_events` analytics for the dashboard overview. Read-only, calculated at query time.
> Parent: `docs/PHASE4.0-DESIGN.md` (query API, time semantics, tenant isolation), `docs/PHASE3.5C-DESIGN.md` (`telemetry_events` table), `docs/PHASE3-IDENTITY-ARCHITECTURE.md` (tenant model, guards).

---

## 1. Objective

Provide the frontend dashboard with pre-aggregated telemetry analytics so it does NOT need to fetch thousands of logs and compute counts in the browser. Analytics are **read-only**, derived strictly from `public.telemetry_events` at query time, and scoped to `organization_id + project_id`.

This phase answers: *how many logs, what severity mix, which services are noisy, how the error rate trends over time.*

---

## 2. Endpoint

```
GET /api/v1/organizations/:orgId/projects/:projectId/analytics/overview
```

- **No** global `/api/v1/projects/:projectId/analytics` — violates tenant isolation.
- Lives under `src/telemetry/presentation/` as `TelemetryAnalyticsController` (separate from `TelemetryQueryController` to keep log listing single-responsibility).
- Registered in `TelemetryModule`.
- Same prefix/versioning as Phase 4.0 (`api` + `VersioningType.URI` default `1`).

---

## 3. Authorization

Reuse Phase 4.0 guard chain exactly:

```
Request → JwtAuthGuard (Bearer jwt → kid + tokenVersion → request.user)
        → OrgMembershipGuard (:orgId + userId → memberRepo.findByOrgAndUser → 403 if not member → request.organization={orgId,role})
        → ProjectScopeGuard (:projectId + orgId → projectRepo.findByIdAndOrganization → 403 if not in org → request.project={projectId,orgId})
        → RolesGuard (@Roles('VIEWER') → ROLE_HIERARCHY[role] >= VIEWER)
        → TelemetryAnalyticsController
        → TelemetryAnalyticsService
        → TelemetryAnalyticsRepository (RPC)
```

- **Required role:** `VIEWER` and above (`OWNER 4 > ADMIN 3 > MEMBER 2 > VIEWER 1`). No new roles; no `SUPER_ADMIN`.
- `organizationId`/`projectId` never from query/body — from `request.organization`/`request.project`. Any `?organizationId=` is `forbidNonWhitelisted → 400`.

---

## 4. Query parameters

| Param | Type | Required | Validation | Semantics |
|-------|------|----------|------------|-----------|
| `from` | `ISO-8601` | optional | `@IsOptional() @IsISO8601()` | Inclusive lower bound on `timestamp` |
| `to` | `ISO-8601` | optional | same | Exclusive upper bound on `timestamp` |

- No other filters in 4.1 (level/service/traceId/search remain on `/logs`). This keeps analytics bounded and simple.
- Unknown query keys → `400` via global `ValidationPipe` (`whitelist:true, forbidNonWhitelisted:true`).

---

## 5. Response contract

Returned via `TransformInterceptor` as `{success:true, data:<overview>, message:''}`.

```ts
class AnalyticsOverviewDto {
  from: string; // ISO8601 — echo of resolved window start
  to: string;   // ISO8601 — echo of resolved window end
  totalLogs: number; // int >=0
  levels: {
    debug: number;
    info: number;
    warn: number;
    error: number;
    fatal: number;
  };
  errorRate: number; // 0..1, (error+fatal)/totalLogs, 0 when totalLogs===0
  services: Array<{
    service: string; // canonical service name
    count: number;   // total for service in window
    errorCount: number; // where level in ('error','fatal')
  }>; // sorted count DESC, top 20
  timeline: Array<{
    timestamp: string; // ISO8601 — bucket start (truncated)
    count: number;
    errorCount: number;
  }>; // sorted timestamp ASC, bounded
}
```

- **Not exposed:** `organizationId`, `projectId`, `apiKeyId`, `attributes`, raw messages.
- `levels` always contains all 5 keys even when 0 — frontend does not infer missing keys.
- `services` top **20** (documented, deterministic).
- `timeline` bucketing documented in §9.

---

## 6. Time-window semantics

- `from` **inclusive** `timestamp >= :from`, `to` **exclusive** `timestamp < :to` — identical to Phase 4.0.
- **Defaults:** both omitted → `to = now()`, `from = now() - 24h`
  - only `from` → `to = now()`
  - only `to` → `from = to - 24h`
- **Validation:** `from < to` else `400`; both must be valid `ISO8601`; malformed `orgId`/`projectId` → `400` (guard `UUID_REGEX`); cross-org project → `403`; non-member → `403`.
- **Maximum window:** `30 days` (`to - from ≤ 30 * 24h`) else `400`. Prevents unbounded `COUNT(*)` scan. Same constant as `TelemetryQueryService` (`MAX_WINDOW_MS`).
- DB uses `timestamp` column only (`ingested_at` not used for analytics window).

---

## 7. Error-rate definition

```
errorRate = (error + fatal) / totalLogs   if totalLogs > 0
          = 0                             if totalLogs === 0
```

- `error` and `fatal` counts come from `levels` map.
- Returns `number` `0..1` (e.g. `0.0604` not `"6.04%"`), `double precision` in DB.

---

## 8. Service aggregation

- `SELECT service, COUNT(*) AS count, COUNT(*) FILTER (WHERE level IN ('error','fatal')) AS errorCount`
- `WHERE organization_id=:org AND project_id=:proj AND timestamp >=:from AND timestamp < :to`
- `GROUP BY service ORDER BY count DESC LIMIT 20`
- Top-20 chosen to bound payload (~20 * 3 fields) while covering typical projects (<20 services). Beyond 20 the tail is merged server-side later; for 4.1 truncating is acceptable. Documented.
- `service` already canonical via normalizer (`lower`, sanitized); grouping is case-sensitive exact (all stored canonical).

---

## 9. Timeline bucket strategy

Goal: chart-friendly, bounded buckets.

- `window ≤ 24h` → **hourly** buckets (`date_trunc('hour', timestamp)`)
- `24h < window ≤ 7 days` → **6-hour** buckets (`to_timestamp(floor(extract(epoch from timestamp)/21600)*21600)`)
- `window > 7 days` → **daily** buckets (`date_trunc('day', timestamp)`)

- `timestamp` in each entry is bucket start (truncated), ISO8601.
- Buckets bounded:
  - 24h hourly → ≤24 buckets
  - 7d 6-hour → ≤28 buckets
  - 30d daily → ≤30 buckets
  - Worst case 24h is the largest count but still small.
- Implementation returns **only buckets that contain at least one event**, ordered `ASC`. If window has no events → `timeline: []` (consistent empty representation, documented alongside `totalLogs=0`). We do NOT synthesize empty buckets via `generate_series` in 4.1 to keep the function simple; synthesize later if chart needs zero-filled gaps.

Documented explicitly.

---

## 10. PostgreSQL aggregation strategy

**MUST aggregate in DB, not in Node.js.**

- **One RPC** `public.get_telemetry_analytics_overview(p_organization_id uuid, p_project_id uuid, p_from timestamptz, p_to timestamptz)` returns `jsonb`:
  ```json
  { "totalLogs":..., "levels": {...}, "errorRate":..., "services":[...], "timeline":[...] }
  ```
- Implementation inside PL/pgSQL:
  - `v_total := (SELECT COUNT(*) FROM telemetry_events WHERE org/project/timestamp window)`
  - `v_levels := jsonb_object_agg` over 5 literal levels left-joined to `GROUP BY level` — guarantees all 5 keys.
  - `v_services := jsonb_agg` over `GROUP BY service ... LIMIT 20`
  - `v_timeline` branching on `v_window` to choose bucket expression, then `GROUP BY bucket`
  - `v_error_rate` from `v_levels`
  - Single round-trip: repository calls `supabase.rpc('get_telemetry_analytics_overview', {p_organization_id, p_project_id, p_from: from.toISOString(), p_to: to.toISOString()})`.
- Fallback for hermetic tests (in-memory repo) aggregates in JS but mirrors invariants; production path always via RPC.
- No `N+1`, no per-level/per-service queries, no loading raw rows.
- **Do NOT** introduce Prisma/ORM, Elasticsearch, ClickHouse, materialized views.

If Supabase JS builder were used, `COUNT FILTER`/`GROUP BY` cannot be expressed cleanly, hence RPC is the narrowly scoped choice per project conventions.

---

## 11. Index usage

Existing indexes from `20260903000001_create_telemetry_events.sql` remain sufficient:

- `(organization_id, project_id, timestamp DESC)` — covers `WHERE org/project AND timestamp BETWEEN` for all three aggregates.
- `(project_id, service, timestamp DESC)` — helps service breakdown.
- `(project_id, level, timestamp DESC)` — helps level counts.
- No new index added in 4.1. `GROUP BY service` and `GROUP BY bucket` benefit from the org+project+timestamp index plus hash aggregation; adding `service` or `level` covering indexes is deferred until `EXPLAIN ANALYZE` shows need on large datasets. `ILIKE` not relevant here.

If a future `EXPLAIN` shows sequential scan hot, a composite `(project_id, timestamp)` already exists and would be chosen.

---

## 12. Tenant isolation

- **Controller** enforces guard chain (§3).
- **Service** receives `orgId, projectId` from verified `request.organization`/`request.project` — never from query.
- **Repository/RPC** enforces `WHERE organization_id = p_organization_id AND project_id = p_project_id` on **every** aggregate sub-query. No query path accepts only `projectId`.
- Cross-tenant: `Alice ∈ Org A` → `GET /organizations/:orgA/projects/:projectB/...` where `projectB ∈ Org B` → `ProjectScopeGuard` `403`. Valid project in other org does not leak via timeline/services.
- DTO echoes only `from/to` — not `orgId/projectId`.

---

## 13. Empty-data behavior

For `totalLogs = 0` in window:

```json
{
  "from": "...",
  "to": "...",
  "totalLogs": 0,
  "levels": {"debug":0,"info":0,"warn":0,"error":0,"fatal":0},
  "errorRate": 0,
  "services": [],
  "timeline": []
}
```

- Chosen: empty arrays for `services`/`timeline` (not zero-filled buckets) — consistent with "return empty or zero representation" prompt; simpler and avoids synthesizing 24 empty hourly buckets when chart can render empty state.
- Documented.

---

## 14. Top-N behavior

- Services limited to **TOP 20** by `count DESC`. Ties resolved by postgres ordering (arbitrary but deterministic per query). If project has >20 services, the lowest-count services are omitted. This bounds payload to ~20 objects. Documented in API docs.

---

## 15. Testing

- **Unit — analytics service:** default 24h window, custom window, exactly 30d window, >30d → 400, `from==to`/`from>to` → 400, invalid ISO → 400, `errorRate` (total 0 → 0, only errors, mixed), `levels` always 5 keys, `services` sorted desc limit 20, `timeline` hourly/6h/daily branching, boundary `timestamp==from` included / `timestamp==to` excluded, empty-data zeros.
- **Unit — repository:** all aggregates include `organization_id` + `project_id`; never `project_id` alone; RPC params are `from.toISOString()` inclusive/exclusive.
- **E2E (hermetic in-memory stub):** `VIEWER/ADMIN/OWNER/MEMBER` can read `200`, non-member `403`, cross-org `403`, malformed org/project → `400`, default window, custom window, 30d window, >30d → `400`, `from==to`/`from>to` → `400`, invalid `from/to` → `400`, no telemetry → zeros, only info, only errors, only fatal, mixed levels, multiple services, >20 services, boundary events at `from` vs `to`.
- Regression: all Phase 4.0 `GET /logs` cases still pass.

Hermetic: stub implements same bucket logic in JS for tests; no real DB needed.

---

## 16. Known limitations

- Timeline returns only non-empty buckets; chart must handle gaps (future `generate_series` zero-fill can be added).
- No caching (Redis exists but deferred); repeated dashboard calls hit DB aggregation each time.
- No materialized views; 30-day `COUNT` over 100k rows is fine via indexes but will degrade beyond ~10M — deferred to phase with `pg_stat` analysis.
- No per-service timeline; only global timeline + per-service totals.
- No search/level-filtered analytics in 4.1 — only time-windowed.
- Analytics calculated at query time from `telemetry_events`; not pre-aggregated.
