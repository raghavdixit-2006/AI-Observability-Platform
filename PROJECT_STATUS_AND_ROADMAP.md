# AI Observability Platform — Capabilities & Future Roadmap

**Document Version:** 1.0.0  
**Last Updated:** November 2026  
**Audience:** Engineering Team, System Architects, Product Leads  
**Reference Architecture:** [`PROJECT.md`](file:///d:/programming/AI-Observability-Platform/PROJECT.md), [`TECH_STACK.md`](file:///d:/programming/AI-Observability-Platform/TECH_STACK.md), [`BACKEND_ROUTES.md`](file:///d:/programming/AI-Observability-Platform/BACKEND_ROUTES.md), [`ARCHITECTURE-DECISIONS.md`](file:///d:/programming/AI-Observability-Platform/ARCHITECTURE-DECISIONS.md)

---

## 1. Executive Summary

The **AI-Powered Observability Platform** is a distributed, multi-tenant system designed for real-time log ingestion, canonical normalization, machine learning error classification, statistical anomaly detection, AI-assisted root cause analysis (RCA), and incident lifecycle tracking.

The platform bridges traditional log storage (like ELK/Datadog) and AI-driven Site Reliability Engineering (SRE) by actively understanding telemetry streams rather than just indexing raw text.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 HIGH-LEVEL PLATFORM MAP                                │
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                        │
│   Applications / Clients                                                               │
│       │ (REST / x-api-key)                                                             │
│       ▼                                                                                │
│   Ingestion Service (NestJS) ──────► Kafka [telemetry.raw]                             │
│                                              │                                         │
│                                              ▼                                         │
│                                     Normalizer Consumer                                │
│                                              │                                         │
│                                              ▼                                         │
│                                      Kafka [telemetry.normalized]                      │
│                                              │                                         │
│                       ┌──────────────────────┴──────────────────────┐                  │
│                       ▼                                             ▼                  │
│            Persistence Consumer                         ML Classifier Consumer         │
│                       │                                             │                  │
│                       ▼                                             ▼                  │
│             PostgreSQL [telemetry_events]                Python Service (FastAPI)      │
│                       ▲                                             │                  │
│                       │                                             ▼                  │
│            Statistical Anomaly Detector            PostgreSQL [telemetry_classifications]│
│                       │                                                                │
│                       ▼                                                                │
│            PostgreSQL [anomalies] ──► Gemini AI Explanation Provider                   │
│                       │                                                                │
│                       ▼                                                                │
│            PostgreSQL [incidents] ──► Next.js 15 Web Dashboard                         │
│                                                                                        │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. What the Platform is Capable of Currently

### 2.1 Multi-Tenant Identity, Authentication & Access Control (RBAC)
- **Tenant Isolation**: Strict hierarchical multi-tenancy where `Organization` is the sovereign tenant. Every project, API key, log event, anomaly, and incident is bound to both `organization_id` and `project_id`.
- **User Authentication**:
  - Secure registration and login using bcrypt password hashing.
  - Dual-token JWT session management: short-lived access tokens (15m) with key ID (`kid`) rotation and cryptographically peppered refresh tokens with token-version revocation.
  - Fully integrated in frontend via [`apps/frontend/contexts/auth-context.tsx`](file:///d:/programming/AI-Observability-Platform/apps/frontend/contexts/auth-context.tsx).
- **Organization & Membership Management**:
  - Full CRUD operations for organizations (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`).
  - Invite, manage, promote, and remove organization members.
  - Default organization auto-selection on first login.
- **Project Boundary Enforcement**:
  - Projects can only exist within an organization.
  - NestJS guards (`JwtAuthGuard`, `OrgMembershipGuard`, `ProjectScopeGuard`, `RolesGuard`) enforce boundaries at the HTTP entry point. No endpoint authorizes using `projectId` alone.
- **Ingestion API Key Lifecycle**:
  - High-entropy, HMAC-SHA256 hashed API keys (`obs_live_...`).
  - Scoped strictly to an organization and project.
  - Create, list, rotate, and revoke keys via dashboard or API.

### 2.2 Asynchronous, Distributed Telemetry Ingestion Pipeline
- **Edge Ingestion Endpoint**:
  - `POST /api/v1/ingest/logs` authenticated via `x-api-key`.
  - Performs schema validation, attaches audit metadata (collector, client IP, timestamp), and returns `202 Accepted` immediately without blocking on storage.
- **Kafka Buffering**:
  - Ingestion publishes raw events to Kafka topic `telemetry.raw` keyed by `projectId` to maintain partition ordering.
- **Canonical Log Normalization**:
  - `RawTelemetryConsumer` consumes `telemetry.raw` under group `telemetry-normalizer`.
  - Normalizes timestamps to ISO-8601 UTC (with drift sanity bounds).
  - Sanitizes and truncates message bodies ($\le 4096$ chars), handling empty strings as `'(empty)'`.
  - Normalizes log levels (`debug`, `info`, `warn`, `error`, `fatal`).
  - Publishes validated, canonical `NormalizedTelemetryEvent` (v1 schema) to Kafka topic `telemetry.normalized`.
- **Durable Event Persistence**:
  - `NormalizedTelemetryConsumer` consumes `telemetry.normalized` under group `telemetry-persistence`.
  - Persists logs to PostgreSQL table `telemetry_events`.
  - Guaranteed idempotent writes via `UNIQUE(project_id, event_id)` with ADR-0001 log-and-skip delivery semantics.

### 2.3 Log Querying & Aggregated Telemetry Analytics
- **Structured Log Explorer API**:
  - `GET /api/v1/organizations/:orgId/projects/:projectId/logs`.
  - Bounded, stable cursor-based pagination (no expensive `OFFSET` scans).
  - Filterable by `from`, `to`, `level`, `service`, `traceId`, `spanId`, and case-insensitive text search.
- **Aggregated Analytics Engine**:
  - `GET /api/v1/organizations/:orgId/projects/:projectId/analytics/overview`.
  - Returns total log counts, error counts, error rate percentages, severity breakdowns, and noisy service distributions calculated directly in PostgreSQL.

### 2.4 ML-Powered Log Error Classification (Phase 2)
- **Standalone Python FastAPI Service** (`ml/log-classifier`):
  - Pre-trained Scikit-learn Pipeline (TF-IDF vectorizer + regularized Logistic Regression classifier).
  - Classifies log messages into `ERROR` or `NON_ERROR` with estimated confidence scores and latency metrics.
  - Fail-closed inter-service security: requires `X-Internal-Token` matching `ML_SERVICE_SECRET`.
  - Isolated inside Docker network (`expose: ['8000']`, no host port exposure).
- **Decoupled Classification Consumer**:
  - `TelemetryClassificationConsumer` listens to `telemetry.normalized` under its own Kafka group (`telemetry-classifier`).
  - **Zero Blast Radius**: Completely isolated from `telemetry-persistence`. An ML service slowdown or failure cannot stall normal log persistence.
  - Pre-filters empty/whitespace/`'(empty)'` messages to avoid useless inference calls.
  - Bounded HTTP execution: 3,000ms timeout with AbortController, 2 attempts, 150ms backoff ($\le 6.2\text{s}$ total worst-case).
  - Persists predictions into `telemetry_classifications` with composite idempotency `UNIQUE(project_id, event_id, model_name, model_version)`.
- **Interactive AI Log Sandbox**:
  - `POST /api/v1/organizations/:orgId/projects/:projectId/logs/predict` allows developers to test arbitrary log strings against the model directly from the UI.

### 2.5 Statistical Anomaly Detection & AI Root Cause Explanations
- **Deterministic Anomaly Detector**:
  - Evaluates log volume spikes/drops and error rate spikes using statistical baselines (Z-scores over 7-day windows).
  - Categorizes severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) using mathematical ground truth rather than LLM guesswork.
  - Idempotently stored in `public.anomalies`.
- **AI-Assisted Root Cause Analysis (Gemini Integration)**:
  - `GET .../anomalies/:anomalyId/explanation` gathers contextual evidence (pre/post bucket metrics, service breakdown, representative error logs, trace IDs).
  - Calls Google Gemini (or test mock) using strict separation between evidence and prompt instructions.
  - Returns structured, human-readable hypotheses, root-cause summaries, and recommended mitigation steps without allowing the AI to hallucinate statistical metrics.

### 2.6 Incident Management Foundation
- **Durable Incident Entities**:
  - `public.incidents` groups correlated anomalies over time windows.
  - Tracks severity, affected metrics, anomaly counts, first seen, and last seen timestamps.
- **Operational Lifecycle**:
  - State transitions: `OPEN` $\rightarrow$ `ACKNOWLEDGED` $\rightarrow$ `RESOLVED` $\rightarrow$ `REOPENED`.
  - Records user audit trails (`acknowledgedBy`, `resolvedBy`, timestamps).

### 2.7 Modern Next.js 15 Web Application
- **Pages & Modules Implemented**:
  - **Auth (`/login`)**: Registration, login, token refresh, and automatic redirection.
  - **Dashboard (`/dashboard`)**: Metric cards (total logs, error rate, active anomalies, open incidents), severity charts, and service breakdown.
  - **Log Explorer (`/logs`)**: Search filters, time picker, level badges, JSON detail drawer, and interactive AI Log Classifier modal.
  - **Anomalies (`/anomalies`)**: Tabular list of detected statistical anomalies with severity badges and on-demand "AI Explain" modal.
  - **Incidents (`/incidents`, `/incidents/[id]`)**: Incident triage board with status filters and state transition action buttons.
  - **Projects & Organizations (`/projects`, `/organizations`)**: Create, switch, and manage workspaces.
  - **Settings (`/settings`)**: Member role management, API key generator with copyable cURL/Node/Python snippets, and live system health monitor.

---

## 3. Current Operational Considerations

| Component | Status | Required Action |
| :--- | :---: | :--- |
| **Database Migration** | Unapplied on live cloud DB | Run `apps/backend/supabase/migrations/20260909000001_create_telemetry_classifications.sql` via Supabase CLI (`npx supabase db push`) or Supabase SQL Editor. The DAL currently runs with a graceful in-memory fallback. |
| **Python Testing** | Containerized only | Python unit tests require Docker (`docker build -t log-classifier-test ml/log-classifier && docker run --rm log-classifier-test python -m unittest discover -s tests`) because host Windows Python lacks global `joblib`. |
| **Kafka Heartbeats** | Fully bounded | Execution time per event is capped at $\le 6.2\text{s}$, remaining well below KafkaJS's 30s `sessionTimeout`. |

---

## 4. What Needs to Be Implemented Next (Roadmap)

The platform has established a rock-solid foundation for ingestion, identity, persistence, and classification. The following phases represent the natural evolution toward a fully automated AI SRE platform.

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│                                   FEATURE ROADMAP                                     │
├───────────────────────┬────────────────────────────────┬──────────────────────────────┤
│ Phase                 │ Milestone Name                 │ Core Focus                   │
├───────────────────────┼────────────────────────────────┼──────────────────────────────┤
│ **Phase 4.4+ (Next)** │ Real-Time Background Detector  │ Cron / Worker for Anomalies  │
│ **Phase 4.5**         │ Incident Correlation Engine    │ Auto-clustering Anomalies    │
│ **Phase 5.1**         │ Multi-Channel Alert Engine     │ Slack, Discord, Webhooks     │
│ **Phase 5.2**         │ Live Log & Incident Streaming  │ WebSockets / SSE             │
│ **Phase 6.0**         │ Distributed Tracing Engine     │ OpenTelemetry Spans & Graphs │
│ **Phase 7.0**         │ Advanced ML & SRE Agent        │ Auto-Remediation & Runbooks  │
└───────────────────────┴────────────────────────────────┴──────────────────────────────┘
```

### 4.1 Phase 4.4+ — Background Anomaly Detection Scheduler
- **Problem**: Anomalies are currently evaluated on-demand when requested via API.
- **What to build**:
  - Implement a background worker (using BullMQ, Redis, or NestJS `@Cron` scheduler) that runs every 1–5 minutes.
  - Automatically queries the latest bucket of `telemetry_events`, executes `detectAndPersist`, and writes new anomalies to `public.anomalies`.
  - Emits telemetry metrics for detection lag.

### 4.2 Phase 4.5 — Automated Incident Correlation Engine
- **Problem**: Individual anomalies are detected per-metric (e.g. error rate spike on service A), but distributed outages cause multiple related anomalies across services.
- **What to build**:
  - Correlation worker that groups concurrent anomalies across services within sliding time windows (e.g., 10-minute buckets).
  - Merges matching anomalies into a single `public.incidents` record.
  - Automatically updates `anomalyCount`, `severity`, and `lastSeenAt`.

### 4.3 Phase 5.1 — Multi-Channel Alerting & Notification Engine
- **Problem**: Engineers currently must check the dashboard manually to see open incidents.
- **What to build**:
  - **Notification Integrations**: Webhook dispatcher, Slack incoming webhooks, Discord webhooks, and Email (SendGrid / Resend).
  - **Alert Rules & Policies**: Configure alert thresholds per project (e.g., "Alert on CRITICAL incidents only" or "Notify channel #prod-alerts").
  - **Anti-Fatigue Guardrails**: Implement alert deduplication, throttling, aggregation windows, and quiet hours to prevent notification storms.

### 4.4 Phase 5.2 — Real-Time Streaming (WebSockets / SSE)
- **Problem**: The frontend log viewer and incident lists currently require periodic manual refresh or polling.
- **What to build**:
  - Implement a NestJS WebSocket Gateway (`/ws/telemetry`) or Server-Sent Events (SSE) endpoint scoped by project.
  - Stream newly normalized log events and newly detected anomalies directly to the browser for a true live "tail -f" log streaming experience.

### 4.5 Phase 6.0 — Distributed Tracing & APM Integration
- **Problem**: The system stores `traceId` and `spanId` on log events, but does not yet ingest, visualize, or correlate OpenTelemetry span trees.
- **What to build**:
  - Ingestion endpoint for OpenTelemetry (OTLP/HTTP) trace payloads.
  - Trace visualization waterfall in the frontend to trace request flows across microservices.
  - Correlate log error events with specific span failures in the waterfall view.

### 4.6 Phase 7.0 — Advanced Machine Learning & Autonomous SRE
- **Model Expansion**:
  - Retrain log classifier on larger production datasets (beyond current 105 samples).
  - Introduce multi-class classification (e.g., categorizing errors into `DATABASE_TIMEOUT`, `OOM`, `NETWORK_FAILURE`, `AUTH_FAILURE`).
- **Autonomous Remediation & Runbook Matching**:
  - Ingest company runbooks and historical post-mortems.
  - Use vector embeddings (pgvector) to match incoming incidents against past solutions and suggest verified shell commands or runbook links.

---

## 5. Architectural Quality Checklist

| Attribute | Implementation Status | Notes |
| :--- | :---: | :--- |
| **Tenant Isolation** | **Enforced** | Double-scoped `(org_id, project_id)` on all queries, guarded by NestJS decorators. |
| **Database Integrity** | **Enforced** | Strict foreign keys, unique constraint deduplication, zero ORM abstraction leakage. |
| **Pipeline Decoupling** | **Enforced** | Kafka consumer groups (`telemetry-persistence`, `telemetry-classifier`) run completely independently. |
| **Delivery Semantics** | **ADR-0001 Compliant** | At-least-once with log-and-skip; bounded retries prevent broker blocking. |
| **API Contract Stability** | **Enforced** | Standard `{success, data, message}` envelopes; zero client-controlled tenant fields. |
| **Security Boundaries** | **Enforced** | ML service internal-only (`expose: ['8000']`); fail-closed `X-Internal-Token`; redacted logs. |
| **Test Coverage** | **Passing** | 15 / 15 telemetry backend test suites passed (120 / 120 tests passing). Clean Nest build. |

---

## 6. How to Run & Verify the Platform

### Running Backend Services
```bash
# 1. Start core infrastructure (PostgreSQL, Kafka, Redis, ML service)
docker compose up -d

# 2. Run backend in development
npm --prefix apps/backend run start:dev

# 3. Run backend unit & integration tests
npm --prefix apps/backend run test -- telemetry

# 4. Verify production build
npm --prefix apps/backend run build
```

### Running Frontend
```bash
# Start Next.js development server
npm --prefix apps/frontend run dev
# Dashboard available at: http://localhost:3000
```
