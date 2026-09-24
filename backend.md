# Backend Architecture, API Reference & Frontend Integration Guide (`backend.md`)

> **File Location**: Project Root (`/backend.md`)  
> **Backend Base URL**: `http://localhost:4000/api/v1`  
> **Global Prefix**: `/api` | **API Versioning**: `v1` (URI versioned: `/api/v1/...`)  
> **Primary Technology Stack**: NestJS 11, TypeScript, Supabase PostgreSQL, Redis (ioredis), Apache Kafka (kafkajs), Pino Logger, Google Gemini AI (1.5 Flash), Python FastAPI ML (standalone)  
> **Purpose**: Serves as the authoritative source of truth regarding backend capabilities, endpoints, data contracts, database schemas, and integration points for frontend feature development.

---

## Table of Contents

1. [Architectural Overview & Technical Topology](#1-architectural-overview--technical-topology)
2. [Folder Structure & File Responsibilities](#2-folder-structure--file-responsibilities)
3. [Global Network Contracts: Envelope, Errors & Pagination](#3-global-network-contracts-envelope-errors--pagination)
4. [Authentication & Authorization Model](#4-authentication--authorization-model)
5. [Database Models, Schema & Supabase Migrations](#5-database-models-schema--supabase-migrations)
6. [Complete API Endpoint Catalog & Request/Response Contracts](#6-complete-api-endpoint-catalog--requestresponse-contracts)
   - [6.1 System & Health Probes](#61-system--health-probes)
   - [6.2 Authentication (`/auth`)](#62-authentication-auth)
   - [6.3 Organizations (`/organizations`)](#63-organizations-organizations)
   - [6.4 Organization Members (`/organizations/:orgId/members`)](#64-organization-members-organizationsorgidmembers)
   - [6.5 Projects (`/organizations/:orgId/projects`)](#65-projects-organizationsorgidprojects)
   - [6.6 Project Ingestion API Keys (`/organizations/:orgId/projects/:projectId/api-keys`)](#66-project-ingestion-api-keys-organizationsorgidprojectsprojectidapi-keys)
   - [6.7 Telemetry Ingestion Plane (`/ingest`)](#67-telemetry-ingestion-plane-ingest)
   - [6.8 Telemetry Logs Querying (`/organizations/:orgId/projects/:projectId/logs`)](#68-telemetry-logs-querying-organizationsorgidprojectsprojectidlogs)
   - [6.9 Telemetry Analytics & Trends (`/organizations/:orgId/projects/:projectId/analytics`)](#69-telemetry-analytics--trends-organizationsorgidprojectsprojectidanalytics)
   - [6.10 Telemetry Anomalies & AI Root Cause (`/organizations/:orgId/projects/:projectId/anomalies`)](#610-telemetry-anomalies--ai-root-cause-organizationsorgidprojectsprojectidanomalies)
   - [6.11 Incident Management Lifecycle (`/organizations/:orgId/projects/:projectId/incidents`)](#611-incident-management-lifecycle-organizationsorgidprojectsprojectidincidents)
7. [Asynchronous Event Processing & Intelligence Pipeline](#7-asynchronous-event-processing--intelligence-pipeline)
8. [Backend-to-Frontend Mapping Matrix](#8-backend-to-frontend-mapping-matrix)
9. [Frontend Mismatches, Known Gaps & Limitations](#9-frontend-mismatches-known-gaps--limitations)

---

## 1. Architectural Overview & Technical Topology

The backend is built as a **Modular Monolith** with an **Event-Driven Asynchronous Pipeline**:

```
                       ┌───────────────────────────────────────────────┐
                       │                   CLIENTS                     │
                       │  (Next.js Web Dashboard / Telemetry SDKs/CLI) │
                       └──────┬─────────────────────────────────┬──────┘
                              │ Bearer JWT                      │ x-api-key: ak_...
                              ▼                                 ▼
┌───────────────────────────────────────────┐     ┌────────────────────────────┐
│         CONTROL & QUERY PLANE             │     │      INGESTION PLANE       │
│  - NestJS REST Controllers                │     │  - POST /api/v1/ingest/logs│
│  - JWT Authentication & RBAC Guards       │     │  - Fast HMAC validation    │
│  - Scoped Query Services                  │     │  - 202 Accepted Response   │
└──────┬───────────────────────┬────────────┘     └─────────────┬──────────────┘
       │                       │                                │
       ▼                       ▼                                ▼
┌──────────────┐       ┌──────────────┐           ┌────────────────────────────┐
│  PostgreSQL  │       │    Redis     │           │    Kafka (telemetry.raw)   │
│  (Supabase)  │       │  (ioredis)   │           └─────────────┬──────────────┘
│  - Relational│       │  - Cache/    │                         │
│  - Analytics │       │    Health    │                         ▼
│    RPC Funcs │       └──────────────┘           ┌────────────────────────────┐
└──────▲───────┘                                  │   RawTelemetryConsumer     │
       │                                          │   (Normalization Worker)   │
       │                                          └─────────────┬──────────────┘
       │                                                        │
       │                                                        ▼
       │                                          ┌────────────────────────────┐
       │                                          │ Kafka (telemetry.normalized│
       │                                          └─────────────┬──────────────┘
       │                                                        │
       │ Persist Events                                         ▼
       ├──────────────────────────────────────────┌────────────────────────────┐
       │                                          │ NormalizedTelemetryConsumer│
       │                                          │ (Batch Persistence Sink)   │
       │                                          └────────────────────────────┘
       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                            INTELLIGENCE LAYER                                │
│  - TelemetryAnomalyService: Deterministic 7-day baseline Z-score detection   │
│  - AnomalyPersistenceService: Upserts detected statistical outliers          │
│  - IncidentDetectionService: Correlates anomalies into persistent incidents  │
│  - AiExplanationProviderImpl: Gemini 1.5 Flash prompt engine for RCA         │
│  - Python ML Service (ml/log-classifier): Standalone FastAPI model on :8000  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Key Architectural Boundaries
1. **Control Plane**: Handles user identity, organizations, tenant isolation, RBAC membership, and project settings.
2. **Data Ingestion Plane**: High-throughput `/api/v1/ingest/logs` endpoint guarded by fast HMAC-SHA256 API keys. Accepts batches, publishes to Kafka (`telemetry.raw.v1`), and returns immediate `202 Accepted` without blocking on database writes or AI inference.
3. **Normalization & Persistence Pipeline**: Kafka consumer translates raw heterogeneous logs to `NormalizedTelemetryEvent`, pushing to `telemetry.normalized.v1`, which is then consumed and saved idempotently into `telemetry_events`.
4. **Analytics & Aggregation Engine**: Database stored procedures (`get_telemetry_analytics_overview`, `get_telemetry_bucket_stats`) perform zero-copy aggregations over millions of rows with time-window bucketing (hourly, 6-hourly, daily).
5. **Statistical Anomaly & Incident Correlation**: Compares current metrics against a 7-day historical baseline, flags Z-score spikes/drops, and automatically aggregates related anomalies into manageable incidents with lifecycle states (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`).
6. **Root Cause Analysis (RCA)**: Pulls surrounding log context, error signatures, service distributions, and distributed trace IDs, prompting Gemini AI to produce structured, grounded explanations.

---

## 2. Folder Structure & File Responsibilities

```
apps/backend/src/
├── main.ts                                      # Bootstrap: sets global prefix /api, URI versioning v1, CORS, shutdown hooks
├── app.module.ts                                # Root NestJS module registering all domains, global filters, pipes & interceptors
├── app.controller.ts                            # Root controller (GET /api/v1 service information)
├── app.service.ts                               # App metadata service (service name, uptime, env)
│
├── config/                                      # Configuration infrastructure
│   ├── env.validation.ts                        # Joi schema validating required environment variables at boot
│   ├── app.configuration.ts                     # App config factory (PORT, CORS_ORIGIN, NODE_ENV)
│   ├── database.configuration.ts                # Supabase URL, service role key, schema
│   ├── redis.configuration.ts                   # Redis connection URI
│   ├── kafka.configuration.ts                   # Kafka broker list, client ID, consumer group
│   ├── auth.configuration.ts                    # JWT secrets, active/previous kid, refresh pepper, API key pepper
│   ├── ai.configuration.ts                      # AI provider selection, Gemini API key, model name, timeouts
│   └── app-config.provider.ts                   # Strongly-typed APP_CONFIG injection token
│
├── common/                                      # Cross-cutting concerns & shared infrastructure
│   ├── context/request-context.ts               # Request context interfaces (JwtAuthContext, ApiKeyContext)
│   ├── decorators/
│   │   ├── current-user.decorator.ts            # @CurrentUser() extracts authenticated JWT payload
│   │   ├── current-organization.decorator.ts    # @CurrentOrganization() extracts verified org context
│   │   ├── public.decorator.ts                  # @Public() bypasses global JwtAuthGuard
│   │   └── roles.decorator.ts                   # @Roles('OWNER', 'ADMIN', ...) role decorator
│   ├── guards/
│   │   ├── org-membership.guard.ts              # Guard validating user belongs to :orgId parameter
│   │   └── roles.guard.ts                       # Guard enforcing hierarchical organization roles
│   ├── filters/
│   │   └── all-exceptions.filter.ts             # Global exception filter normalizing errors to { success: false, data: null, ... }
│   ├── interceptors/
│   │   └── transform.interceptor.ts             # Global interceptor wrapping responses in { success: true, data: T, message: "" }
│   └── utils/
│       └── generate-request-id.ts               # Generates UUID request identifiers for tracing
│
├── infrastructure/                              # Low-level external clients & drivers
│   ├── database/                                # Supabase / PostgreSQL connectivity
│   │   ├── database.providers.ts                # Supabase service_role client provider
│   │   ├── database.health-indicator.ts         # Terminus health indicator pinging Postgres
│   │   └── supabase-database.probe.ts           # Verification query probe
│   ├── redis/                                   # Redis cache & connection manager
│   │   ├── redis.providers.ts                   # ioredis client provider
│   │   ├── redis-connection.service.ts          # Connection lifecycle management
│   │   └── redis.health-indicator.ts            # Redis PING health indicator
│   └── kafka/                                   # Kafka event streaming
│       ├── kafka.providers.ts                   # kafkajs client provider
│       ├── kafka-connection.service.ts          # Kafka cluster connection management
│       ├── kafka-message-publisher.ts           # Kafka publisher implementation
│       ├── kafka-consumer-runner.ts             # Background consumer runner
│       └── kafka.health-indicator.ts            # Cluster admin health check (broker connectivity)
│
├── messaging/                                   # Messaging abstractions
│   ├── message-publisher.port.ts                # MessagePublisher interface
│   ├── message-consumer.port.ts                 # MessageSubscriber & MessageHandler interfaces
│   └── messaging.constants.ts                   # Injection tokens (MESSAGE_PUBLISHER, MESSAGE_SUBSCRIBER)
│
├── health/                                      # Application observability & health probes
│   ├── health.controller.ts                     # GET /health/live and GET /health/ready
│   └── health.constants.ts                      # Memory ceiling constants (heap/rss limits)
│
├── auth/                                        # User authentication & token management
│   ├── domain/                                  # RefreshToken entity, repository port, token types
│   ├── infrastructure/                          # BcryptPasswordHasher, HmacTokenHasher, SupabaseRefreshTokenRepository
│   ├── application/                             # AuthService (login/register/refresh/logout), TokenService (JWT signing/kid)
│   └── presentation/                            # AuthController, JwtAuthGuard, RegisterDto, LoginDto, RefreshDto, LogoutDto
│
├── users/                                       # User identity module
│   ├── domain/                                  # User entity, UserRepository port
│   ├── infrastructure/                          # SupabaseUserRepository (users table queries)
│   └── application/                             # UsersService
│
├── organizations/                               # Organization multi-tenant module
│   ├── domain/                                  # Organization, OrganizationMember entities, OrganizationRole enum & hierarchy
│   ├── infrastructure/                          # SupabaseOrganizationRepository, SupabaseOrganizationMemberRepository
│   ├── application/                             # OrganizationsService, OrganizationMembersService
│   └── presentation/                            # OrganizationsController, OrgMembershipGuard, RolesGuard, DTOs
│
├── projects/                                    # Scoped projects within organizations
│   ├── domain/                                  # Project entity, ProjectStatus ('active' | 'archived'), ProjectRepository port
│   ├── infrastructure/                          # SupabaseProjectRepository
│   ├── application/                             # ProjectsService (CRUD, org scoping)
│   └── presentation/                            # ProjectsController, ProjectScopeGuard, CreateProjectDto, UpdateProjectDto
│
├── api-keys/                                    # Ingestion API key management
│   ├── domain/                                  # ApiKey entity, ApiKeyRepository port
│   ├── infrastructure/                          # ApiKeyGenerator (ak_ prefix, crypto secret, HMAC-SHA256), SupabaseApiKeyRepository
│   ├── application/                             # ApiKeysService (create, list, rotate, revoke, validateRawKey)
│   └── presentation/                            # ApiKeysController, ApiKeyGuard, CreateApiKeyDto
│
├── ingestion/                                   # Telemetry ingestion ingress plane
│   ├── domain/                                  # RawTelemetryEvent interface, TELEMETRY_RAW_TOPIC ('telemetry.raw.v1')
│   ├── application/                             # IngestionService (UUID generation, timestamp normalization, Kafka publish)
│   └── presentation/                            # IngestController (POST /ingest/logs -> 202 Accepted), IngestLogsRequestDto
│
├── telemetry/                                   # Telemetry normalization, query, analytics, anomaly & AI explanation
│   ├── domain/                                  # TelemetryEvent, NormalizedTelemetryEvent, Anomaly, AIExplanation entities & ports
│   ├── application/
│   │   ├── telemetry-normalizer.service.ts      # DefaultTelemetryNormalizer (canonical standardizer)
│   │   ├── telemetry-persistence.service.ts     # TelemetryPersistenceService (database batch writer)
│   │   ├── telemetry-query.service.ts           # TelemetryQueryService (cursor paginated log search)
│   │   ├── telemetry-analytics.service.ts       # TelemetryAnalyticsService (invokes overview RPC)
│   │   ├── telemetry-anomaly.service.ts         # TelemetryAnomalyService (statistical Z-score detection against 7d baseline)
│   │   ├── anomaly-persistence.service.ts       # AnomalyPersistenceService (persists detected anomalies)
│   │   ├── anomaly-query.service.ts             # AnomalyQueryService (queries stored anomalies, triggers detectAndPersist)
│   │   ├── anomaly-explanation.service.ts       # AnomalyExplanationService (gathers context and invokes AI provider)
│   │   ├── anomaly-utils.ts                     # Z-score math, bucket selection, severity assignment
│   │   ├── cursor.ts                            # Base64 cursor encode/decode
│   │   └── ports/ai-explanation.provider.port.ts# AIExplanationProvider interface
│   ├── infrastructure/
│   │   ├── kafka/raw-telemetry.consumer.ts      # Consumer for telemetry.raw.v1 -> normalizes -> emits to sink
│   │   ├── kafka/normalized-telemetry.consumer.ts# Consumer for telemetry.normalized.v1 -> writes to DB
│   │   ├── kafka/normalized-kafka.sink.ts       # Publishes normalized events to telemetry.normalized.v1
│   │   ├── ai/ai-explanation.provider.impl.ts   # Calls Gemini 1.5 Flash REST API or mock provider with schema validation
│   │   ├── ai/ai-result.dto.ts                  # Class-validator DTO ensuring strict AI JSON output
│   │   ├── supabase-telemetry-event.repository.ts
│   │   ├── supabase-telemetry-analytics.repository.ts
│   │   ├── supabase-anomaly.repository.ts
│   │   └── supabase-anomaly-context.repository.ts
│   └── presentation/
│       ├── telemetry-query.controller.ts        # GET /organizations/:orgId/projects/:projectId/logs
│       ├── telemetry-analytics.controller.ts    # GET /organizations/:orgId/projects/:projectId/analytics/overview
│       ├── telemetry-anomaly.controller.ts      # GET /organizations/:orgId/projects/:projectId/anomalies
│       ├── telemetry-anomaly-explanation.controller.ts # GET /.../anomalies/:anomalyId/explanation
│       └── dto/                                 # QueryLogsDto, QueryAnalyticsDto, QueryAnomaliesDto, AnomalyDto, etc.
│
├── incidents/                                   # Incident lifecycle management
│   ├── domain/                                  # Incident entity (status: OPEN|ACKNOWLEDGED|RESOLVED; severity: MEDIUM|HIGH|CRITICAL)
│   ├── infrastructure/                          # SupabaseIncidentRepository
│   ├── application/
│   │   ├── incident-detection.service.ts        # Correlates anomalies within 30m into incidents; updates count & severity
│   │   └── incidents.service.ts                 # List, findById, acknowledge, resolve, reopen
│   └── presentation/                            # IncidentsController, IncidentDto, QueryIncidentsDto
│
└── logging/                                     # Structured logging
    └── pino.config.ts                           # Pino config with redaction of Authorization headers, passwords, cookies
```

---

## 3. Global Network Contracts: Envelope, Errors & Pagination

### 3.1 Global Response Envelope (`TransformInterceptor`)
All successful HTTP responses (`200 OK`, `201 Created`, `202 Accepted`) are automatically wrapped in a standardized envelope:

```typescript
interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message: string; // Typically empty string "" for successful operations
}
```

> **Frontend Implementation Rule**: Any frontend client (fetch/axios) **must** unwrap `response.data` to access the payload (e.g. `const payload = (await res.json()).data`).

### 3.2 Global Error Envelope (`AllExceptionsFilter`)
All application exceptions (`400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `500 Internal Server Error`, `503 Service Unavailable`) return a uniform error structure:

```typescript
interface ApiErrorResponse {
  success: false;
  data: null;
  message: string;                    // Human-readable message (or joined validation constraints)
  error?: Record<string, unknown>;    // Optional diagnostic context (stripped of sensitive fields)
}
```

### 3.3 Validation & Bad Request Formatting
Class-validator is globally enforced with:
- `whitelist: true`: Unknown fields in request bodies are stripped.
- `forbidNonWhitelisted: true`: Requests with unknown fields trigger `400 Bad Request`.
- `transform: true`: Automatic type coercion according to TypeScript/DTO decorators.

### 3.4 Cursor-Based Pagination Contract
All high-volume query endpoints (`logs`, `anomalies`, `incidents`) use deterministic, opaque cursor pagination:
- **Request Parameter**: `cursor` (base64 string) and `limit` (integer, default `50`, maximum `100`).
- **Response Format**:
  ```json
  {
    "items": [ ... ],
    "nextCursor": "ZXlKaGJHY2lPaUpTVXpVeE1pSXNJblI1Y0NJNklrcFhWQ0o5..." // null when no more pages
  }
  ```
- **Internal Structure**: Cursor is a base64-encoded JSON string:
  ```json
  { "timestamp": "2026-09-04T06:30:00.000Z", "id": "uuid-here" }
  ```

---

## 4. Authentication & Authorization Model

The backend enforces two distinct authentication paradigms:

### 4.1 Scheme A: User JWT Bearer Token (Control Plane & Queries)
Used for all administrative, management, and query operations.
- **Header**: `Authorization: Bearer <access_token>`
- **Token Mechanism**:
  - Signed using HMAC-SHA256 (`JWT_ACCESS_SECRET`) with key rotation support (`kid` header, supports active `v1` and previous `v0`).
  - Access Token Payload: `{ sub: userId, email: string, jti: string, kid: string, tv: number }`
  - Short lifetime (default 15 minutes).
  - Validated against the database user `token_version` on every request. If `user.token_version !== payload.tv`, the token is rejected immediately (`401 Unauthorized`), allowing instant single-user session revocation without Redis lookups.
- **Refresh Token Mechanism**:
  - High-entropy opaque random string generated on login.
  - Stored in `refresh_tokens` table as an HMAC-SHA256 hash using `JWT_REFRESH_PEPPER`.
  - Exchanged at `POST /api/v1/auth/refresh` for a new access token and rotated refresh token.

#### Role-Based Access Control (RBAC) Hierarchy
Membership is scoped to each organization (`organization_members` table). Roles have strict integer weights:

| Role | Weight | Permissions |
| :--- | :---: | :--- |
| **`OWNER`** | `4` | Full organization ownership; update organization settings, manage billing, assign roles (including promoting to Owner), delete organization. |
| **`ADMIN`** | `3` | Create/update/delete projects; create/rotate/revoke API keys; invite members; update roles (cannot demote/remove Owners). |
| **`MEMBER`** | `2` | Read projects, telemetry logs, analytics, anomalies; **acknowledge, resolve, and reopen incidents**. |
| **`VIEWER`** | `1` | Read-only access to projects, telemetry logs, analytics, anomalies, and incident details. |

### 4.2 Scheme B: Ingestion API Key (Data Plane)
Used strictly for telemetry ingestion at `POST /api/v1/ingest/logs`.
- **Header**: `x-api-key: ak_<base64_secret>` OR `Authorization: Bearer ak_<base64_secret>`
- **Format**: Prefixed with `ak_` (e.g. `ak_live_7d8e9f...`).
- **Security Storage**: The raw key is returned **only once** upon generation. The database stores only the `prefix` (first 16 chars) and a secure HMAC-SHA256 `key_hash` salted with `API_KEY_PEPPER`.
- **Project Scope**: Each key is bound to exactly one `project_id` and one `organization_id`. The ingestion controller inherits these IDs directly from the key.

---

## 5. Database Models, Schema & Supabase Migrations

All models are defined in pure SQL migrations under `apps/backend/supabase/migrations/`:

### 5.1 `users` (`20260830000001_create_users_and_refresh_tokens.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK, `default gen_random_uuid()` |
| `email` | `varchar(254)` | Unique case-insensitive index `lower(email)` |
| `display_name` | `varchar(128)` | Nullable |
| `password_hash` | `varchar(72)` | Bcrypt hash |
| `email_verified_at` | `timestamptz` | Nullable |
| `token_version` | `integer` | Default `0`, incremented to revoke tokens |
| `created_at` / `updated_at` | `timestamptz` | Default `now()`, managed by trigger |
| `deleted_at` | `timestamptz` | Soft delete support |

### 5.2 `refresh_tokens` (`20260830000001_create_users_and_refresh_tokens.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `user_id` | `uuid` | FK `users(id) ON DELETE CASCADE` |
| `token_hash` | `varchar(128)` | Unique, HMAC-SHA256 hex |
| `expires_at` | `timestamptz` | Expiration date |
| `revoked_at` | `timestamptz` | Nullable, set on logout/rotation |
| `last_used_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | Default `now()` |

### 5.3 `organizations` (`20260831000001_create_organizations_and_members.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `name` | `varchar(128)` | `check (char_length(btrim(name)) > 0)` |
| `slug` | `varchar(64)` | Unique where `deleted_at IS NULL`, format `^[a-z0-9-]+$` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |
| `deleted_at` | `timestamptz` | Soft delete |

### 5.4 `organization_members` (`20260831000001_create_organizations_and_members.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `organization_id` | `uuid` | FK `organizations(id) ON DELETE CASCADE` |
| `user_id` | `uuid` | FK `users(id) ON DELETE CASCADE` |
| `role` | `varchar(16)` | Check `('OWNER','ADMIN','MEMBER','VIEWER')` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |
| **Composite PK** | `(organization_id, user_id)` | |

### 5.5 `projects` (`20260901000001_create_projects.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `organization_id` | `uuid` | FK `organizations(id) ON DELETE RESTRICT` |
| `name` | `varchar(128)` | Non-empty |
| `slug` | `varchar(64)` | Unique per organization `(organization_id, slug)` |
| `description` | `varchar(512)` | Nullable |
| `status` | `varchar(16)` | Check `('active', 'archived')`, default `'active'` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |
| `deleted_at` | `timestamptz` | Soft delete |

### 5.6 `api_keys` (`20260902000001_create_api_keys.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `project_id` | `uuid` | FK `projects(id) ON DELETE RESTRICT` |
| `organization_id` | `uuid` | FK `organizations(id) ON DELETE RESTRICT` |
| `prefix` | `varchar(16)` | Unique lookup key (e.g. `ak_live_a1b2c3`) |
| `key_hash` | `varchar(128)` | HMAC-SHA256 hash |
| `name` | `varchar(64)` | Human label |
| `expires_at` | `timestamptz` | Optional expiry timestamp |
| `last_used_at` | `timestamptz` | Updated upon ingestion requests |
| `revoked_at` | `timestamptz` | Nullable, set on revocation/rotation |
| `created_by` | `uuid` | FK `users(id)` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

### 5.7 `telemetry_events` (`20260903000001_create_telemetry_events.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `organization_id` | `uuid` | FK `organizations(id)` |
| `project_id` | `uuid` | FK `projects(id)` |
| `event_id` | `uuid` | Client/Ingestion UUID |
| `ingestion_id` | `uuid` | Batch identifier |
| `timestamp` | `timestamptz` | Log event timestamp |
| `ingested_at` | `timestamptz` | Server ingress timestamp |
| `level` | `varchar(16)` | Check `('debug','info','warn','error','fatal')` |
| `message` | `varchar(4096)` | Raw normalized message |
| `service` | `varchar(64)` | Service name identifier |
| `trace_id` | `varchar(128)` | Optional OpenTelemetry trace ID |
| `span_id` | `varchar(128)` | Optional OpenTelemetry span ID |
| `attributes` | `jsonb` | Arbitrary key-value metadata (capped at 50 keys) |
| `created_at` | `timestamptz` | Default `now()` |
| **Unique Index** | `(project_id, event_id)` | Idempotent persistence guarantee |

### 5.8 `anomalies` (`20260906000001_create_anomalies.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `organization_id` | `uuid` | FK `organizations(id)` |
| `project_id` | `uuid` | FK `projects(id)` |
| `anomaly_id` | `varchar(64)` | Deterministic SHA-256 hash `^[a-f0-9]{64}$` |
| `timestamp` | `timestamptz` | Bucket start time |
| `metric` | `varchar(32)` | Check `('log_volume', 'error_rate')` |
| `value` | `double precision` | Observed metric value |
| `baseline_mean` | `double precision` | 7-day historical mean |
| `baseline_stddev` | `double precision` | 7-day historical standard deviation |
| `z_score` | `double precision` | Calculated Z-score (`(val - mean) / stddev`) |
| `direction` | `varchar(16)` | Check `('spike', 'drop')` |
| `severity` | `varchar(16)` | Check `('medium', 'high', 'critical')` |
| `reason` | `varchar(512)` | Text explanation summary |
| `created_at` | `timestamptz` | Default `now()` |
| **Unique Index** | `(project_id, anomaly_id)`| Tenant-scoped anomaly uniqueness |

### 5.9 `incidents` (`20260907000001_create_incidents.sql`)
| Column | Type | Constraints / Details |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `organization_id` | `uuid` | FK `organizations(id)` |
| `project_id` | `uuid` | FK `projects(id)` |
| `title` | `text` | E.g., `"Error rate spike"` |
| `description` | `text` | Formatted summary of correlated anomalies |
| `status` | `text` | Check `('OPEN', 'ACKNOWLEDGED', 'RESOLVED')` |
| `severity` | `text` | Check `('MEDIUM', 'HIGH', 'CRITICAL')` |
| `metric` | `text` | Check `('log_volume', 'error_rate')` |
| `direction` | `text` | Check `('spike', 'drop')` |
| `started_at` | `timestamptz` | First observed anomaly timestamp |
| `last_seen_at` | `timestamptz` | Most recent correlated anomaly timestamp |
| `anomaly_count` | `integer` | Number of aggregated anomalies (default 1) |
| `resolved_at` | `timestamptz` | Timestamp when marked resolved |
| `acknowledged_at` | `timestamptz` | Timestamp when marked acknowledged |
| `acknowledged_by` | `uuid` | FK `users(id) ON DELETE SET NULL` |
| `resolved_by` | `uuid` | FK `users(id) ON DELETE SET NULL` |
| `created_at` / `updated_at` | `timestamptz` | Default `now()` |

### 5.10 Database Functions & Stored Procedures (RPCs)
1. **`get_telemetry_analytics_overview(p_organization_id, p_project_id, p_from, p_to)`**:
   Computes aggregated total volume, 5-level breakdown (`debug`, `info`, `warn`, `error`, `fatal`), overall error rate, top 20 services by log count, and histogram timeline bucketed by hour (for $\le$ 24h), 6 hours (for $\le$ 7d), or 1 day (for $\le$ 30d).
2. **`get_telemetry_bucket_stats(p_organization_id, p_project_id, p_from, p_to, p_bucket)`**:
   Uses `generate_series` to generate zero-filled buckets (`'1 hour'`, `'6 hour'`, `'1 day'`) with `total` and `error_total` for baseline anomaly detection.

---

## 6. Complete API Endpoint Catalog & Request/Response Contracts

### 6.1 System & Health Probes

#### `GET /api/v1`
- **Auth**: Public
- **Description**: Returns backend service identification, environment, and uptime.
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "serviceName": "observability-backend",
      "environment": "development",
      "uptimeSeconds": 142
    },
    "message": ""
  }
  ```

#### `GET /api/v1/health/live`
- **Auth**: Public
- **Description**: Process liveness probe.
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": { "status": "ok", "info": {}, "error": {}, "details": {} },
    "message": ""
  }
  ```

#### `GET /api/v1/health/ready`
- **Auth**: Public
- **Description**: Readiness probe checking memory heap/rss limits, PostgreSQL, Redis, and Kafka cluster connectivity.
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "status": "ok",
      "info": {
        "memory_heap": { "status": "up" },
        "memory_rss": { "status": "up" },
        "postgres": { "status": "up" },
        "redis": { "status": "up" },
        "kafka": { "status": "up", "brokers": 1 }
      },
      "error": {},
      "details": {
        "memory_heap": { "status": "up" },
        "memory_rss": { "status": "up" },
        "postgres": { "status": "up" },
        "redis": { "status": "up" },
        "kafka": { "status": "up", "brokers": 1 }
      }
    },
    "message": ""
  }
  ```

---

### 6.2 Authentication (`/auth`)

#### `POST /api/v1/auth/register`
- **Auth**: Public
- **Request Body**:
  ```json
  {
    "email": "engineer@company.com",
    "password": "Password123!",
    "displayName": "Jane Doe"
  }
  ```
  | Field | Type | Required | Constraints |
  | :--- | :--- | :--- | :--- |
  | `email` | `string` | Yes | Valid email format |
  | `password` | `string` | Yes | Min 8, Max 72 chars |
  | `displayName` | `string` | No | Max 128 chars |
- **Success Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
      "email": "engineer@company.com",
      "displayName": "Jane Doe",
      "createdAt": "2026-09-04T06:00:00.000Z"
    },
    "message": ""
  }
  ```

#### `POST /api/v1/auth/login`
- **Auth**: Public
- **Request Body**:
  ```json
  {
    "email": "engineer@company.com",
    "password": "Password123!"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOi...",
      "refreshToken": "7f8b9e...",
      "user": {
        "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
        "email": "engineer@company.com",
        "displayName": "Jane Doe"
      }
    },
    "message": ""
  }
  ```

#### `POST /api/v1/auth/refresh`
- **Auth**: Public
- **Request Body**:
  ```json
  {
    "refreshToken": "7f8b9e..."
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOi...",
      "refreshToken": "a1b2c3..."
    },
    "message": ""
  }
  ```

#### `POST /api/v1/auth/logout`
- **Auth**: `Bearer <access_token>`
- **Request Body**:
  ```json
  {
    "refreshToken": "a1b2c3..."
  }
  ```
- **Success Response**: `204 No Content` (Empty body)

#### `GET /api/v1/auth/me`
- **Auth**: `Bearer <access_token>`
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
      "email": "engineer@company.com",
      "displayName": "Jane Doe",
      "emailVerifiedAt": null,
      "createdAt": "2026-09-04T06:00:00.000Z",
      "tokenVersion": 0
    },
    "message": ""
  }
  ```

---

### 6.3 Organizations (`/organizations`)

#### `POST /api/v1/organizations`
- **Auth**: `Bearer <access_token>`
- **Description**: Creates a new tenant organization. The creator is assigned `OWNER`.
- **Request Body**:
  ```json
  {
    "name": "Cloud Native Labs",
    "slug": "cloud-native-labs"
  }
  ```
  | Field | Type | Required | Constraints |
  | :--- | :--- | :--- | :--- |
  | `name` | `string` | Yes | 1 - 128 characters |
  | `slug` | `string` | Yes | 1 - 64 characters, regex `^[a-z0-9-]+$` |
- **Success Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "name": "Cloud Native Labs",
      "slug": "cloud-native-labs",
      "createdAt": "2026-09-04T06:10:00.000Z",
      "updatedAt": "2026-09-04T06:10:00.000Z"
    },
    "message": ""
  }
  ```

#### `GET /api/v1/organizations`
- **Auth**: `Bearer <access_token>`
- **Description**: Lists all organizations where the authenticated user holds membership, with their role.
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
        "name": "Cloud Native Labs",
        "slug": "cloud-native-labs",
        "role": "OWNER"
      }
    ],
    "message": ""
  }
  ```

#### `GET /api/v1/organizations/:orgId`
- **Auth**: `Bearer <access_token>` (Requires membership in `:orgId`)
- **Success Response (`200 OK`)**: Returns single organization object.

#### `PATCH /api/v1/organizations/:orgId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Request Body**:
  ```json
  {
    "name": "Cloud Native Global",
    "slug": "cloud-native-global"
  }
  ```
- **Success Response (`200 OK`)**: Returns updated organization object.

---

### 6.4 Organization Members (`/organizations/:orgId/members`)

#### `POST /api/v1/organizations/:orgId/members`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Request Body**:
  ```json
  {
    "userId": "9a61ce58-6927-4638-b7e6-123456789abc",
    "role": "MEMBER"
  }
  ```
  | Field | Type | Required | Values |
  | :--- | :--- | :--- | :--- |
  | `userId` | `string` (UUID) | Yes | Valid registered user ID |
  | `role` | `string` | Yes | `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` |
- **Success Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "data": {
      "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "userId": "9a61ce58-6927-4638-b7e6-123456789abc",
      "role": "MEMBER",
      "createdAt": "2026-09-04T06:15:00.000Z"
    },
    "message": ""
  }
  ```

#### `GET /api/v1/organizations/:orgId/members`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "userId": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
        "email": "engineer@company.com",
        "displayName": "Jane Doe",
        "role": "OWNER"
      },
      {
        "userId": "9a61ce58-6927-4638-b7e6-123456789abc",
        "email": "dev@company.com",
        "displayName": "Alex Dev",
        "role": "MEMBER"
      }
    ],
    "message": ""
  }
  ```

#### `PATCH /api/v1/organizations/:orgId/members/:userId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Request Body**: `{ "role": "VIEWER" }`
- **Success Response (`200 OK`)**: Returns updated member object.

#### `DELETE /api/v1/organizations/:orgId/members/:userId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Success Response**: `204 No Content`

---

### 6.5 Projects (`/organizations/:orgId/projects`)

#### `POST /api/v1/organizations/:orgId/projects`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Request Body**:
  ```json
  {
    "name": "Payments Core",
    "slug": "payments-core",
    "description": "Primary transactional payments processing engine"
  }
  ```
  | Field | Type | Required | Constraints |
  | :--- | :--- | :--- | :--- |
  | `name` | `string` | Yes | 1 - 128 characters |
  | `slug` | `string` | Yes | 1 - 64 chars, regex `^[a-z0-9-]+$` |
  | `description` | `string` | No | Max 512 characters |
- **Success Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
      "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "name": "Payments Core",
      "slug": "payments-core",
      "description": "Primary transactional payments processing engine",
      "status": "active",
      "createdAt": "2026-09-04T06:20:00.000Z",
      "updatedAt": "2026-09-04T06:20:00.000Z"
    },
    "message": ""
  }
  ```

#### `GET /api/v1/organizations/:orgId/projects`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Success Response (`200 OK`)**: Array of projects.

#### `GET /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Success Response (`200 OK`)**: Single project entity.

#### `PATCH /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Request Body**:
  ```json
  {
    "name": "Payments Service v2",
    "status": "active"
  }
  ```
  *(Status options: `"active"` or `"archived"`).*
- **Success Response (`200 OK`)**: Updated project entity.

#### `DELETE /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Success Response**: `204 No Content`

---

### 6.6 Project Ingestion API Keys (`/organizations/:orgId/projects/:projectId/api-keys`)

#### `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Description**: Creates a new ingestion API key.
- **Request Body**:
  ```json
  {
    "name": "Production Kubernetes Collector",
    "expiresAt": "2027-01-01T00:00:00.000Z"
  }
  ```
  | Field | Type | Required | Constraints |
  | :--- | :--- | :--- | :--- |
  | `name` | `string` | Yes | 1 - 64 characters |
  | `expiresAt` | `string` (ISO 8601) | No | Must be in the future |
- **Success Response (`201 Created`)**:
  > **CRITICAL**: `rawKey` is provided **once** in this response and cannot be retrieved again.
  ```json
  {
    "success": true,
    "data": {
      "id": "18f8c9ec-cfad-4e58-944e-128a1c97a522",
      "prefix": "ak_live_7d8e9f2a",
      "name": "Production Kubernetes Collector",
      "projectId": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
      "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "expiresAt": "2027-01-01T00:00:00.000Z",
      "createdAt": "2026-09-04T06:25:00.000Z",
      "rawKey": "ak_live_7d8e9f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e"
    },
    "message": ""
  }
  ```

#### `GET /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "18f8c9ec-cfad-4e58-944e-128a1c97a522",
        "prefix": "ak_live_7d8e9f2a",
        "name": "Production Kubernetes Collector",
        "projectId": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
        "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
        "expiresAt": "2027-01-01T00:00:00.000Z",
        "lastUsedAt": "2026-09-04T07:15:30.000Z",
        "revokedAt": null,
        "createdBy": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
        "createdAt": "2026-09-04T06:25:00.000Z"
      }
    ],
    "message": ""
  }
  ```

#### `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId/rotate`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Description**: Revokes the existing key and generates a new key with identical configuration.
- **Success Response (`200 OK`)**: Returns new key object including fresh `rawKey`.

#### `DELETE /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId`
- **Auth**: `Bearer <access_token>` (Requires role `ADMIN` or `OWNER`)
- **Description**: Revokes an API key immediately.
- **Success Response**: `204 No Content`

---

### 6.7 Telemetry Ingestion Plane (`/ingest`)

#### `POST /api/v1/ingest/logs`
- **Auth**: `x-api-key: ak_...` OR `Authorization: Bearer ak_...`
- **Status Code**: `202 Accepted`
- **Request Body**:
  ```json
  {
    "logs": [
      {
        "timestamp": "2026-09-04T06:30:00.000Z",
        "level": "error",
        "message": "Connection pool timeout acquiring client from pg-cluster",
        "service": "orders-service",
        "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
        "spanId": "00f067aa0ba902b7",
        "attributes": {
          "poolSize": 20,
          "waitingClients": 45,
          "region": "us-east-1"
        }
      }
    ]
  }
  ```
  | Field | Type | Required | Constraints |
  | :--- | :--- | :--- | :--- |
  | `logs` | `array` | Yes | 1 to 100 items per request |
  | `logs[].timestamp` | `string` (ISO 8601) | No | Defaults to current server ingress timestamp if omitted |
  | `logs[].level` | `string` | Yes | `debug`, `info`, `warn`, `warning`, `error`, `fatal`, `critical`, `panic` |
  | `logs[].message` | `string` | Yes | Max 8,192 characters |
  | `logs[].service` | `string` | No | Max 128 characters (defaults to `"unknown"`) |
  | `logs[].traceId` | `string` | No | Max 64 characters |
  | `logs[].spanId` | `string` | No | Max 64 characters |
  | `logs[].attributes` | `object` | No | JSON object (maximum 50 keys, excess discarded) |
- **Success Response (`202 Accepted`)**:
  ```json
  {
    "success": true,
    "data": {
      "ingestionId": "1b0ecf72-97b4-4e2a-bb33-4f2766029302",
      "ingested": 1
    },
    "message": ""
  }
  ```

---

### 6.8 Telemetry Logs Querying (`/organizations/:orgId/projects/:projectId/logs`)

#### `GET /api/v1/organizations/:orgId/projects/:projectId/logs`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Query Parameters**:
  | Query Param | Type | Default | Constraints / Description |
  | :--- | :--- | :--- | :--- |
  | `from` | `string` (ISO 8601) | 24 hours ago | Start timestamp. Range between `from` and `to` cannot exceed 30 days. |
  | `to` | `string` (ISO 8601) | Current time | End timestamp. Must be strictly after `from`. |
  | `level` | `string` | All | Filter by level: `debug`, `info`, `warn`, `error`, `fatal` |
  | `service` | `string` | All | Filter by service name (max 64 chars) |
  | `traceId` | `string` | All | Exact match trace identifier (max 128 chars) |
  | `spanId` | `string` | All | Exact match span identifier (max 128 chars) |
  | `search` | `string` | All | Substring case-insensitive match on log `message` (max 256 chars) |
  | `limit` | `integer` | `50` | Items per page (min 1, max 100) |
  | `cursor` | `string` | None | Opaque cursor returned by previous page |
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "data": [
        {
          "id": "78291244-a02b-4789-9dbb-0c25a195dcf7",
          "eventId": "f784ef3c-b638-4e58-963a-23bca01e4a11",
          "ingestionId": "1b0ecf72-97b4-4e2a-bb33-4f2766029302",
          "timestamp": "2026-09-04T06:30:00.000Z",
          "ingestedAt": "2026-09-04T06:30:00.120Z",
          "level": "error",
          "message": "Connection pool timeout acquiring client from pg-cluster",
          "service": "orders-service",
          "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
          "spanId": "00f067aa0ba902b7",
          "attributes": {
            "poolSize": 20,
            "waitingClients": 45,
            "region": "us-east-1"
          }
        }
      ],
      "nextCursor": "ZXlKaGJHY2lPaUpTVXpVeE1pSXNJblI1Y0NJNklrcFhWQ0o5..."
    },
    "message": ""
  }
  ```

---

### 6.9 Telemetry Analytics & Trends (`/organizations/:orgId/projects/:projectId/analytics`)

#### `GET /api/v1/organizations/:orgId/projects/:projectId/analytics/overview`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Query Parameters**:
  - `from` *(optional ISO 8601, defaults to 24h ago)*
  - `to` *(optional ISO 8601, defaults to now)*
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "from": "2026-09-03T06:30:00.000Z",
      "to": "2026-09-04T06:30:00.000Z",
      "totalLogs": 28450,
      "levels": {
        "debug": 4200,
        "info": 21800,
        "warn": 1850,
        "error": 580,
        "fatal": 20
      },
      "errorRate": 0.02108,
      "services": [
        {
          "service": "orders-service",
          "count": 14200,
          "errorCount": 420
        },
        {
          "service": "auth-service",
          "count": 10100,
          "errorCount": 110
        }
      ],
      "timeline": [
        {
          "timestamp": "2026-09-04T05:00:00.000Z",
          "count": 1200,
          "errorCount": 12
        },
        {
          "timestamp": "2026-09-04T06:00:00.000Z",
          "count": 1850,
          "errorCount": 380
        }
      ]
    },
    "message": ""
  }
  ```

---

### 6.10 Telemetry Anomalies & AI Root Cause (`/organizations/:orgId/projects/:projectId/anomalies`)

#### `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Query Parameters**:
  - `from` *(optional ISO 8601, defaults to 24h ago)*
  - `to` *(optional ISO 8601, defaults to now)*
  - `metric` *(optional: `"log_volume"`, `"error_rate"`)*
  - `severity` *(optional: `"medium"`, `"high"`, `"critical"`)*
  - `direction` *(optional: `"spike"`, `"drop"`)*
  - `limit` *(integer 1-100, default 50)*
  - `cursor` *(optional string)*
- **Side Effect**: Querying this endpoint automatically triggers deterministic Z-score detection over the requested window and upserts new anomalies into the database.
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "anomalyId": "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
          "timestamp": "2026-09-04T06:00:00.000Z",
          "metric": "error_rate",
          "value": 0.2054,
          "baselineMean": 0.012,
          "baselineStdDev": 0.004,
          "zScore": 48.35,
          "direction": "spike",
          "severity": "critical",
          "reason": "Error rate spiked to 20.5% (z-score: 48.35)"
        }
      ],
      "anomalies": [ ... ],
      "nextCursor": null,
      "from": "2026-09-03T06:00:00.000Z",
      "to": "2026-09-04T06:00:00.000Z",
      "bucketSize": "1h"
    },
    "message": ""
  }
  ```
  *(Note: Controller returns both `items` and `anomalies` keys containing the same array).*

#### `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies/:anomalyId/explanation`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Params**: `anomalyId` (64-character hex string)
- **Description**: Gathers contextual telemetry around the anomaly bucket (service breakdown, error logs, traces) and calls the AI provider (Gemini 1.5 Flash) to generate a structured Root Cause Analysis (RCA).
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "anomaly": {
        "anomalyId": "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069",
        "timestamp": "2026-09-04T06:00:00.000Z",
        "metric": "error_rate",
        "value": 0.2054,
        "baselineMean": 0.012,
        "baselineStdDev": 0.004,
        "zScore": 48.35,
        "direction": "spike",
        "severity": "critical",
        "reason": "Error rate spiked to 20.5% (z-score: 48.35)"
      },
      "explanation": {
        "summary": "Elevated PostgreSQL connection timeouts in orders-service caused severe error rate spike.",
        "observed": [
          "Error rate surged to 20.5% at 06:00 UTC vs 1.2% baseline mean",
          "orders-service accounted for 380 of the 420 observed error logs"
        ],
        "likelyCauses": [
          "PostgreSQL connection pool exhaustion under concurrent checkout traffic",
          "Long-running transactions locking the orders table"
        ],
        "affectedServices": [
          "orders-service",
          "payment-gateway"
        ],
        "evidence": [
          "Connection pool timeout acquiring client from pg-cluster",
          "Trace ID 4bf92f3577b34da6a3ce929d0e0e4736 spanning orders and database"
        ],
        "recommendedChecks": [
          "Check active connections in PostgreSQL via pg_stat_activity",
          "Verify max pool size configurations in orders-service environment settings"
        ],
        "confidence": "high"
      }
    },
    "message": ""
  }
  ```

---

### 6.11 Incident Management Lifecycle (`/organizations/:orgId/projects/:projectId/incidents`)

#### `GET /api/v1/organizations/:orgId/projects/:projectId/incidents`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Query Parameters**:
  - `status` *(optional: `"OPEN"`, `"ACKNOWLEDGED"`, `"RESOLVED"`)*
  - `severity` *(optional: `"MEDIUM"`, `"HIGH"`, `"CRITICAL"`)*
  - `from` / `to` *(optional ISO 8601, max 30 day range)*
  - `limit` *(integer 1-100, default 50)*
  - `cursor` *(optional string)*
- **Success Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "id": "2d9b6264-7fc1-4601-b663-e5d8b74681c0",
          "title": "Error rate spike",
          "description": "Metric error_rate spike with severity CRITICAL first observed at 2026-09-04T06:00:00.000Z last seen at 2026-09-04T06:20:00.000Z with 3 correlated anomalies.",
          "status": "OPEN",
          "severity": "CRITICAL",
          "metric": "error_rate",
          "direction": "spike",
          "startedAt": "2026-09-04T06:00:00.000Z",
          "lastSeenAt": "2026-09-04T06:20:00.000Z",
          "anomalyCount": 3,
          "resolvedAt": null,
          "acknowledgedAt": null,
          "createdAt": "2026-09-04T06:01:00.000Z",
          "updatedAt": "2026-09-04T06:20:00.000Z"
        }
      ],
      "nextCursor": null
    },
    "message": ""
  }
  ```

#### `GET /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId`
- **Auth**: `Bearer <access_token>` (Requires role `VIEWER` or higher)
- **Success Response (`200 OK`)**: Single `IncidentDto` object.

#### `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/acknowledge`
- **Auth**: `Bearer <access_token>` (Requires role `MEMBER`, `ADMIN`, or `OWNER`)
- **Description**: Transitions status from `OPEN` $\rightarrow$ `ACKNOWLEDGED`. Records `acknowledgedAt` and `acknowledgedBy`.
- **Success Response (`200 OK`)**: Updated `IncidentDto` object.

#### `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/resolve`
- **Auth**: `Bearer <access_token>` (Requires role `MEMBER`, `ADMIN`, or `OWNER`)
- **Description**: Transitions status from `OPEN` or `ACKNOWLEDGED` $\rightarrow$ `RESOLVED`. Records `resolvedAt` and `resolvedBy`.
- **Success Response (`200 OK`)**: Updated `IncidentDto` object.

#### `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/reopen`
- **Auth**: `Bearer <access_token>` (Requires role `MEMBER`, `ADMIN`, or `OWNER`)
- **Description**: Transitions status from `RESOLVED` $\rightarrow$ `OPEN`. Clears `resolvedAt` and `resolvedBy`.
- **Success Response (`200 OK`)**: Updated `IncidentDto` object.

---

## 7. Asynchronous Event Processing & Intelligence Pipeline

### 7.1 Kafka Ingestion & Normalization Topics
- **`telemetry.raw.v1`**:
  - Key: `projectId` (preserves partition ordering per tenant project).
  - Produced by: `IngestionService` in `apps/backend/src/ingestion/`.
  - Consumed by: `RawTelemetryConsumer` (group `telemetry-normalizer`).
- **`telemetry.normalized.v1`**:
  - Emitted by: `NormalizedKafkaSink`.
  - Consumed by: `NormalizedTelemetryConsumer` (group `telemetry-persistence`).
  - Writes to: `telemetry_events` table in PostgreSQL.

### 7.2 Anomaly Detection Algorithm
- **Baseline Window**: 7 days prior to the start of the query window.
- **Minimum Requirements**: Requires at least 6 historical baseline sample buckets and a minimum volume threshold of 10 events.
- **Metric Evaluation**:
  - $Z = \frac{\text{Value} - \mu}{\sigma}$
  - `log_volume`: Evaluates total logs per bucket.
  - `error_rate`: Evaluates $\frac{\text{errorCount}}{\text{totalCount}}$.
- **Severity Mapping**:
  - $|Z| \ge 4.0$: `critical`
  - $|Z| \ge 3.0$: `high`
  - $|Z| \ge 2.5$: `medium`
  - $|Z| < 2.5$: Not an anomaly.

### 7.3 Incident Correlation Logic
- **Window**: 30-minute correlation threshold (`CORRELATION_WINDOW_MS = 1800000`).
- **Correlation**: If an active (`OPEN` or `ACKNOWLEDGED`) incident exists for the same `(organization_id, project_id, metric, direction)` within 30 minutes of the anomaly timestamp:
  - Updates `last_seen_at` to the anomaly's timestamp.
  - Increments `anomaly_count`.
  - Upgrades severity if the new anomaly has higher severity.
  - Generates updated aggregate description.
- **Creation**: If no matching incident exists, a new `OPEN` incident is created.

### 7.4 Python ML Log Classifier (`ml/log-classifier`)
- Located in `ml/log-classifier/src/api.py`.
- **Model**: Scikit-learn TF-IDF + Logistic Regression / SGD pipeline (`error_classifier.joblib`).
- **Endpoints**:
  - `GET http://localhost:8000/health`: `{ "status": "ok", "classes": ["NORMAL", "ERROR"] }`
  - `POST http://localhost:8000/predict`: `{ "message": "Connection timeout" }` $\rightarrow$ `{ "classification": "ERROR", "isError": true, "confidence": 0.9854 }`
- **Current Status**: Standalone service. Not directly called by NestJS (NestJS relies on Gemini 1.5 Flash for root-cause synthesis).

---

## 8. Backend-to-Frontend Mapping Matrix

This section maps all existing and prospective frontend pages, views, and components to their supporting backend endpoints:

| Frontend Page / Component | User Interaction / Feature | Backend HTTP Endpoint | Method | Required Role | Request / Response Notes |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Login Page** (`/login`) | Submit email & password | `/api/v1/auth/login` | `POST` | Public | Stores `accessToken` & `refreshToken` in localStorage. |
| **Register Page** (`/register` or modal) | Create developer account | `/api/v1/auth/register` | `POST` | Public | Creates user account. |
| **Auth Context / App Init** | Check current session & profile | `/api/v1/auth/me` | `GET` | User JWT | Validates `token_version`. If 401, triggers token refresh. |
| **Auth Context** | Refresh expired access token | `/api/v1/auth/refresh` | `POST` | Public | Rotates refresh token. |
| **Navbar / User Menu** | Log out current session | `/api/v1/auth/logout` | `POST` | User JWT | Revokes active refresh token in database. |
| **Org Switcher / Sidebar** | List user's organizations | `/api/v1/organizations` | `GET` | User JWT | Returns org array with user's role in each org. |
| **Create Org Modal** | Create new organization | `/api/v1/organizations` | `POST` | User JWT | Creator becomes `OWNER`. |
| **Org Settings** (`/settings`) | Update org name or slug | `/api/v1/organizations/:orgId` | `PATCH` | `ADMIN`+ | Scoped to active organization. |
| **Member Management** (`/settings`) | List organization members | `/api/v1/organizations/:orgId/members` | `GET` | `VIEWER`+ | Shows user emails, display names, and roles. |
| **Member Management** (`/settings`) | Add registered user to org | `/api/v1/organizations/:orgId/members` | `POST` | `ADMIN`+ | Accepts `{ userId, role }`. |
| **Member Management** (`/settings`) | Change member role | `/api/v1/organizations/:orgId/members/:userId` | `PATCH` | `ADMIN`+ | Modifies role between OWNER, ADMIN, MEMBER, VIEWER. |
| **Member Management** (`/settings`) | Remove member from org | `/api/v1/organizations/:orgId/members/:userId` | `DELETE` | `ADMIN`+ | Cannot remove last owner. |
| **Project Switcher / Page** (`/projects`) | List projects in organization | `/api/v1/organizations/:orgId/projects` | `GET` | `VIEWER`+ | Populates project selection across the app. |
| **Create Project Modal** | Create new project | `/api/v1/organizations/:orgId/projects` | `POST` | `ADMIN`+ | Requires `{ name, slug, description }`. |
| **Project Details / Settings** | View/update project | `/api/v1/organizations/:orgId/projects/:projectId` | `GET` / `PATCH` | `ADMIN`+ | Update name or archive project (`status: "archived"`). |
| **API Keys Settings** (`/settings`) | List project API keys | `/api/v1/organizations/:orgId/projects/:projectId/api-keys` | `GET` | `VIEWER`+ | Lists prefix, name, last used, expiry, revoked status. |
| **API Keys Settings** (`/settings`) | Create new ingestion key | `/api/v1/organizations/:orgId/projects/:projectId/api-keys` | `POST` | `ADMIN`+ | Displays `rawKey` in dialog with one-time copy button. |
| **API Keys Settings** (`/settings`) | Rotate ingestion key | `/api/v1/.../api-keys/:apiKeyId/rotate` | `POST` | `ADMIN`+ | Revokes previous key; provides new `rawKey`. |
| **API Keys Settings** (`/settings`) | Revoke key | `/api/v1/.../api-keys/:apiKeyId` | `DELETE` | `ADMIN`+ | Disables key immediately from ingestion. |
| **Dashboard Page** (`/dashboard`) | Summary KPIs & Charts | `/api/v1/organizations/:orgId/projects/:projectId/analytics/overview` | `GET` | `VIEWER`+ | Total logs, error rate, level breakdown, top services, timeline. |
| **Dashboard Page** (`/dashboard`) | Recent active incidents widget | `/api/v1/.../incidents?limit=5&status=OPEN` | `GET` | `VIEWER`+ | Shows latest open incidents. |
| **Logs Explorer** (`/logs`) | Search, filter, stream logs | `/api/v1/organizations/:orgId/projects/:projectId/logs` | `GET` | `VIEWER`+ | Supports search, level, service, traceId, cursor pagination. |
| **Anomalies Explorer** (`/anomalies`) | List statistical outliers | `/api/v1/organizations/:orgId/projects/:projectId/anomalies` | `GET` | `VIEWER`+ | Returns Z-scores, baseline mean/stddev, metric spike/drop. |
| **Anomaly Detail / Drawer** | Request AI Root Cause Analysis | `/api/v1/.../anomalies/:anomalyId/explanation` | `GET` | `VIEWER`+ | Returns structured AI analysis with evidence and checks. |
| **Incidents Page** (`/incidents`) | Filter & list incidents | `/api/v1/organizations/:orgId/projects/:projectId/incidents` | `GET` | `VIEWER`+ | Filters by status (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`), severity. |
| **Incident Details** (`/incidents/[id]`) | View incident timeline & facts | `/api/v1/.../incidents/:incidentId` | `GET` | `VIEWER`+ | Shows metric, direction, start time, last seen, anomaly count. |
| **Incident Actions** | Acknowledge incident | `/api/v1/.../incidents/:incidentId/acknowledge` | `POST` | `MEMBER`+ | Moves status to `ACKNOWLEDGED`. |
| **Incident Actions** | Resolve incident | `/api/v1/.../incidents/:incidentId/resolve` | `POST` | `MEMBER`+ | Moves status to `RESOLVED`. |
| **Incident Actions** | Reopen incident | `/api/v1/.../incidents/:incidentId/reopen` | `POST` | `MEMBER`+ | Moves status back to `OPEN`. |
| **System Health** (`/settings`) | Live process & infra status | `/api/v1`, `/api/v1/health/live`, `/api/v1/health/ready` | `GET` | Public | Real-time status of Postgres, Redis, Kafka, Memory. |

---

## 9. Frontend Mismatches, Known Gaps & Limitations

### 9.1 Missing or Incomplete Backend Features
1. **WebSockets Are NOT Implemented in the Backend**:
   - The frontend contains a `hooks/useWebSocket.ts` hook attempting to connect to a WebSocket server for real-time live log tailing and live incident alerts.
   - The backend currently **does not** instantiate any NestJS WebSocket gateway (`@WebSocketGateway`). In `database.providers.ts`, WebSocket is explicitly stubbed with `FakeWebSocket`.
   - **Frontend Requirement**: Live streaming must currently rely on polling or short-interval fetching until a real-time WebSocket/SSE gateway is implemented in NestJS.
2. **Alert Rules Engine (`/alerts`) Is NOT Implemented in the Backend**:
   - The frontend `/alerts` page currently calls `getAlerts()` from `lib/mock-api.ts`.
   - There is no `alerts` or `notification_channels` table or controller in the backend codebase yet (they exist only in concept design documents).
   - Any alert configuration UI should remain mocked or marked with a "Coming Soon" badge until backend phase 6 is developed.
3. **Python ML Model Integration Is Standalone**:
   - The classifier in `ml/log-classifier` provides a FastAPI inference endpoint on port 8000 (`POST /predict`), but is not connected to Kafka consumers or NestJS controllers.

### 9.2 Key Data Structure Discrepancies to Fix in Frontend
1. **Envelope Unwrapping**:
   - The backend wraps all controller responses in `{ success: boolean, data: T, message: string }`.
   - In several existing frontend components (e.g. `system-health.tsx`, `members-settings.tsx`), `await res.json()` is parsed without reading `.data`, causing runtime errors (e.g. `data.map is not a function`).
2. **AI Explanation Data Structure**:
   - In `apps/frontend/components/anomalies/anomalies-table.tsx`, the component renders:
     `<ReactMarkdown>{explanations[anomaly.anomalyId]}</ReactMarkdown>`
     expecting a raw markdown string.
   - The backend actually returns a structured object:
     ```typescript
     interface AIExplanation {
       summary: string;
       observed: string[];
       likelyCauses: string[];
       affectedServices: string[];
       evidence: string[];
       recommendedChecks: string[];
       confidence: 'low' | 'medium' | 'high';
     }
     ```
   - The frontend should render a dedicated card or tabs displaying the summary, cause bullet points, affected services badges, evidence list, and confidence indicator.
3. **Incident Status Values**:
   - Backend valid statuses: strictly `'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'`.
   - Frontend mock data previously included `'INVESTIGATING'` and `'CLOSED'`. The frontend must adhere to the 3 backend states.
4. **Incident Action Roles**:
   - Acknowledging, resolving, and reopening incidents requires at least `MEMBER` role. `VIEWER` users will receive a `403 Forbidden` response. The UI should disable or hide action buttons if `user.role === 'VIEWER'`.
5. **Adding Organization Members by User ID**:
   - `POST /organizations/:orgId/members` expects `{ "userId": "<UUID>", "role": "..." }`. It does not currently accept an email address or send email invitations because an invite-token flow is not yet built. A future frontend improvement should either support selecting registered users by ID or adding an email-lookup route.
6. **API Key Generation Dialog**:
   - `rawKey` is only returned once in `POST /api-keys` and `POST /api-keys/:id/rotate`. The frontend must show an alert dialog warning users to copy the key immediately.
## Complete API Inventory

| Module | Method | Route | Auth / Role | Description |
|---|---|---|---|---|
| System | GET | /api/v1/ | Public | Root health check |
| System | GET | /api/v1/health/live | Public | Liveness probe |
| System | GET | /api/v1/health/ready | Public | Readiness probe (checks DB, Redis, Kafka) |
| Auth | POST | /api/v1/auth/register | Public | Register new user. Returns user object. |
| Auth | POST | /api/v1/auth/login | Public | Login user. Returns tokens and user object. |
| Auth | POST | /api/v1/auth/refresh | Public | Refresh token rotation. |
| Auth | POST | /api/v1/auth/logout | JWT | Logout user (revokes refresh token). |
| Auth | GET | /api/v1/auth/me | JWT | Get current logged-in user profile. |
| Organizations | POST | /api/v1/organizations | JWT | Create new organization. |
| Organizations | GET | /api/v1/organizations | JWT | List user's organizations. |
| Organizations | GET | /api/v1/organizations/:orgId | JWT (MEMBER+) | Get organization details. |
| Organizations | PATCH | /api/v1/organizations/:orgId | JWT (ADMIN+) | Update organization details. |
| Org Members | POST | /api/v1/organizations/:orgId/members | JWT (ADMIN+) | Add a user to an organization. |
| Org Members | GET | /api/v1/organizations/:orgId/members | JWT (VIEWER+) | List organization members. |
| Org Members | PATCH | /api/v1/organizations/:orgId/members/:userId | JWT (ADMIN+) | Update a member's role. |
| Org Members | DELETE | /api/v1/organizations/:orgId/members/:userId | JWT (ADMIN+) | Remove a member from an organization. |
| Projects | POST | /api/v1/organizations/:orgId/projects | JWT (ADMIN+) | Create a new project. |
| Projects | GET | /api/v1/organizations/:orgId/projects | JWT (VIEWER+) | List organization's projects. |
| Projects | GET | /api/v1/organizations/:orgId/projects/:projectId | JWT (VIEWER+) | Get project details. |
| Projects | PATCH | /api/v1/organizations/:orgId/projects/:projectId | JWT (ADMIN+) | Update project details. |
| Projects | DELETE | /api/v1/organizations/:orgId/projects/:projectId | JWT (ADMIN+) | Delete/archive project. |
| API Keys | POST | /api/v1/organizations/:orgId/projects/:projectId/api-keys | JWT (ADMIN+) | Create new ingestion API key. |
| API Keys | GET | /api/v1/organizations/:orgId/projects/:projectId/api-keys | JWT (VIEWER+) | List project API keys. |
| API Keys | DELETE | /api/v1/.../api-keys/:apiKeyId | JWT (ADMIN+) | Revoke an API key. |
| API Keys | POST | /api/v1/.../api-keys/:apiKeyId/rotate | JWT (ADMIN+) | Rotate an API key. |
| Ingestion | POST | /api/v1/ingest/logs | API Key | Ingest raw telemetry logs into Kafka. |
| Analytics | GET | /api/v1/.../analytics/overview | JWT (VIEWER+) | Get dashboard KPI overview. |
| Logs | GET | /api/v1/.../logs | JWT (VIEWER+) | Query ingested logs with cursor pagination. |
| Anomalies | GET | /api/v1/.../anomalies | JWT (VIEWER+) | List detected statistical anomalies. |
| Anomalies | GET | /api/v1/.../anomalies/:anomalyId/explanation | JWT (VIEWER+) | Request Gemini AI root-cause explanation. |
| Incidents | GET | /api/v1/.../incidents | JWT (VIEWER+) | List auto-correlated incidents. |
| Incidents | GET | /api/v1/.../incidents/:incidentId | JWT (VIEWER+) | Get incident details. |
| Incidents | POST | /api/v1/.../incidents/:incidentId/acknowledge | JWT (MEMBER+) | Acknowledge incident. |
| Incidents | POST | /api/v1/.../incidents/:incidentId/resolve | JWT (MEMBER+) | Resolve incident. |
| Incidents | POST | /api/v1/.../incidents/:incidentId/reopen | JWT (MEMBER+) | Reopen incident. |

**Summary:**
- Total verified endpoints: 35
- Endpoints grouped by module: System (3), Auth (5), Orgs (8), Projects (5), API Keys (4), Ingestion (1), Analytics (1), Logs (1), Anomalies (2), Incidents (5).
- Unverified/Missing: None.

