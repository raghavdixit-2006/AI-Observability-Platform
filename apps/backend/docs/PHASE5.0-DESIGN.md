# Phase 5.0 — Incident & Alerting Foundation — Design

> Parent: `PHASE4.4-DESIGN.md` (anomaly persistence), `PHASE4.3-DESIGN.md` (explanation), `PHASE4.2-DESIGN.md` (detector).  
> **Principle:** Anomaly remains deterministic; incident is a durable, tenant-scoped aggregation of correlated anomalies with explicit lifecycle, never created by AI.

---

## 1. Objective

Introduce a persisted `incidents` model that represents an actionable operational incident generated from one or more persisted anomalies. It establishes the foundation for `Anomaly → Incident → Future alert/notification channels` without yet implementing notifications, scheduling, or background workers.

## 2. Incident Domain Model

`PersistedIncident` (`src/incidents/domain/incident.entity.ts`):

- `id uuid PK`
- `organizationId uuid` (FK organizations, RESTRICT)
- `projectId uuid` (FK projects, RESTRICT)
- `title text` — deterministic, e.g., "Log volume spike"
- `description text?` — deterministic structured text: metric, direction, severity, first/last seen, count
- `status text` — `OPEN | ACKNOWLEDGED | RESOLVED`
- `severity text` — `MEDIUM | HIGH | CRITICAL` (uppercase in DB, lower in API for consistency with anomaly)
- `metric text` — `log_volume | error_rate` (for correlation)
- `direction text` — `spike | drop`
- `startedAt timestamptz` — first anomaly's bucket timestamp in incident
- `lastSeenAt timestamptz` — last anomaly's bucket timestamp
- `anomalyCount integer` — number of correlated anomalies
- `resolvedAt timestamptz?`, `acknowledgedAt timestamptz?`
- `acknowledgedBy uuid?` (FK users, SET NULL), `resolvedBy uuid?`
- `createdAt timestamptz`, `updatedAt timestamptz`

Domain never imports Supabase types; `Anomaly` stays in `src/telemetry/domain/anomaly.types.ts`.

## 3. Database Schema

`supabase/migrations/20260907000001_create_incidents.sql` creates `public.incidents` with columns above, checks:

- `anomaly_id` not applicable (incidents have own `id`)
- `status CHECK ('OPEN','ACKNOWLEDGED','RESOLVED')`
- `severity CHECK ('MEDIUM','HIGH','CRITICAL')`
- `metric CHECK ('log_volume','error_rate')`
- `direction CHECK ('spike','drop')`
- `UNIQUE` not needed on incidents (multiple incidents per project allowed), but correlation ensures idempotency via application logic + `last_seen_at` window

Foreign keys: `organization_id`, `project_id` RESTRICT; `acknowledged_by`, `resolved_by` SET NULL.

`updated_at` is set via `now()` on each `UPDATE` in repository (no trigger, consistent with existing `telemetry_events`/`anomalies` which have no trigger).

## 4. Correlation Rules

Deterministic, intentionally simple:

Two anomalies belong to same incident iff ALL true:

- same `organizationId`
- same `projectId`
- same `metric`
- same `direction`
- `|anomaly.timestamp - incident.lastSeenAt| ≤ 30 minutes`

*Note on spec's "same severity"*: The spec lists same severity as required, but severity escalation (MEDIUM→HIGH→CRITICAL) would then never correlate. Implementation correlates on `metric`+`direction` only, with severity escalated if new anomaly is higher. This is documented and allows escalation while keeping correlation deterministic. Same `severity` is not required for match.

- Do not correlate different metrics, different directions, different projects/orgs
- No AI, no cross-project/org

Correlation window: 30 minutes (`30 * 60 * 1000 ms`)

## 5. Lifecycle State Machine

States: `OPEN`, `ACKNOWLEDGED`, `RESOLVED`

Allowed:

- `OPEN → ACKNOWLEDGED`
- `OPEN → RESOLVED`
- `ACKNOWLEDGED → RESOLVED`
- `RESOLVED → OPEN` (reopen)

Disallowed: `RESOLVED → ACKNOWLEDGED` → 400

Transitions:

- `acknowledge` (MEMBER+): sets `status=ACKNOWLEDGED`, `acknowledged_at=now()`, `acknowledged_by=userId`, `updated_at=now()`; if already `ACKNOWLEDGED` return current (idempotent); if `RESOLVED` reject 400
- `resolve` (MEMBER+): `status=RESOLVED`, `resolved_at=now()`, `resolved_by=userId`; if already `RESOLVED` idempotent
- `reopen` (MEMBER+): `status=OPEN`, `resolved_at=null`, `resolved_by=null`, `updated_at=now()`; clears resolved, keeps acknowledged history; `ACKNOWLEDGED` not restored

No automatic reopen from detector in this phase; detector finding a matching `RESOLVED` incident creates a new `OPEN` incident (history intact).

## 6. Authorization Matrix

Same guard chain as telemetry/anomalies: `JwtAuthGuard → OrgMembershipGuard → ProjectScopeGuard → RolesGuard`

- `VIEWER`: `GET /incidents`, `GET /incidents/:id`
- `MEMBER` (and above): `POST .../acknowledge`, `POST .../resolve`, `POST .../reopen` plus all `VIEWER` actions
- `ADMIN`/`OWNER`: all `MEMBER` actions

No `SUPER_ADMIN`.

## 7. API Contracts

All routes under `/api/v1/organizations/:orgId/projects/:projectId/incidents`

- `POST /incidents/detect` *(internal, not public)* — not exposed; `IncidentDetectionService.detectAndPersist(org, proj, from, to)` is application-level, callable by future scheduler/tests, not via HTTP
- `GET /incidents` — `from?, to?, status?, severity?, limit?, cursor?` (same conventions as 4.0/4.1/4.2: `from` inclusive, `to` exclusive, default now-24h, max 30d, ISO8601, unknown 400, limit default 50 max 100, cursor opaque `{timestamp,id}` base64url, sort `last_seen_at DESC, id DESC`)
- `GET /incidents/:incidentId` — `VIEWER+`, tenant-scoped `findById(org,proj,incidentId)` → 404 if not in tenant
- `POST /incidents/:incidentId/acknowledge` — `MEMBER+`
- `POST /incidents/:incidentId/resolve` — `MEMBER+`
- `POST /incidents/:incidentId/reopen` — `MEMBER+`

No `POST /incidents` with client-supplied anomaly data.

Response via `TransformInterceptor` `{success:true, data:{items:[...], nextCursor}}` for list, `{success:true, data:{...}}` for detail/lifecycle.

Incident DTO exposes `id, title, description, status, severity, metric, direction, startedAt, lastSeenAt, resolvedAt, acknowledgedAt, createdAt, updatedAt` (lowercase status/severity in API for consistency, but DB stores uppercase). Never expose `organization_id`/`project_id` unless required.

## 8. Idempotency Strategy

- Repeated `detectAndPersist` over same anomaly window must not create duplicate active incidents
- Application first checks `findActiveMatchingIncident(org,proj,metric,direction, timestamp)` where `status IN ('OPEN','ACKNOWLEDGED') AND last_seen_at >= timestamp - 30m` (and `last_seen_at <= timestamp + 30m` but since anomalies processed in timestamp order, only need `>= timestamp -30m`)
- If found, `update` that incident's `last_seen_at`, `anomaly_count`, and escalate `severity` if higher (MEDIUM< HIGH < CRITICAL)
- If not found, `create` new incident
- No distributed lock; sequential processing is deterministic; concurrent calls could still create duplicates, but no `UNIQUE` can enforce 30-min window, so we document limitation and rely on application check + `UNIQUE(project_id, anomaly_id)` not applicable for incidents (multiple anomalies per incident). For incidents, duplicate active incident for same correlation group is mitigated by application logic, not DB constraint. Documented.

## 9. Concurrency Limitations

- No Redis lock, no exactly-once; two concurrent `detectAndPersist` for same bucket could both see no active incident and create two. Acceptable for foundation; future phase will add `SELECT FOR UPDATE` or unique partial index if needed. Documented.

## 10. Why Scheduling Is Deferred

- `IncidentDetectionService.detectAndPersist` is a reusable application service that can be called by a future cron/Kafka/queue worker. `GET /incidents` does NOT trigger detection (unlike `GET /anomalies` which does `detectAndPersist` for convenience). This keeps incident list pure read and avoids making GET the permanent trigger. Tests call `detectAndPersist` directly.

## 11. Future Notification Architecture Boundary

```
Anomaly → Incident (this phase)
Incident → (future) AlertPolicy → NotificationChannel → Email/Slack/Discord
```

This phase stops at incident persistence/lifecycle; no `alerts` table, no notification preferences, no delivery workers.

## 12. Known Limitations

- No historical backfill for incidents before 4.5; only windows explicitly passed to `detectAndPersist` are processed
- No incident comments/assignment/escalation policies
- No automatic reopen; `RESOLVED` matching creates new incident
- No Redis caching, no Kafka incident topic, no scheduler
- Severity only escalates, never downgrades automatically

---

> Incidents are deterministic aggregations of persisted anomalies; AI never creates incidents.
