# Backend API Routes Specification (Frontend Integration Guide)

This document provides a comprehensive reference of all backend API routes exposed by the NestJS application to the frontend web application in the **AI Observability Platform**.

---

## 1. Global API Conventions

### Base URL & Versioning
- **Default Base URL:** `http://localhost:4000/api/v1` (configurable via `NEXT_PUBLIC_API_URL`)
- **Global Prefix:** `api`
- **URI Versioning:** `v1` (Default)
- **CORS:** Enabled across all services with wildcard origin reflection (`*`) and `credentials: true`

### Standard Response Envelope
All successful HTTP responses (except `204 No Content`) are intercepted by `TransformInterceptor` and wrapped in:

```json
{
  "success": true,
  "data": <Payload>,
  "message": ""
}
```

### Standard Error Envelope
All application errors and exceptions are captured by `AllExceptionsFilter` and returned in:

```json
{
  "success": false,
  "data": null,
  "message": "Error description or comma-separated validation errors",
  "error": { ...optionalDetails }
}
```

### Authentication & Authorization Headers
1. **User JWT Session:**
   - Header: `Authorization: Bearer <accessToken>`
   - Authenticated via `JwtAuthGuard`
2. **Ingestion API Key:**
   - Header: `x-api-key: <rawApiKey>`
   - Authenticated via `ApiKeyGuard`
3. **Multi-Tenancy & RBAC:**
   - `OrgMembershipGuard`: Verifies that the authenticated user belongs to `:orgId`.
   - `ProjectScopeGuard`: Verifies that `:projectId` exists and belongs to `:orgId`.
   - `RolesGuard` (`@Roles('ADMIN' | 'MEMBER' | 'VIEWER')`):
     - `VIEWER`: Read-only access to logs, analytics, anomalies, incidents, projects, and api-key metadata.
     - `MEMBER`: Viewer privileges + acknowledge, resolve, and reopen incidents.
     - `ADMIN`: Full management of organization metadata, membership, projects, and API key generation/revocation.

---

## 2. API Routes Master Table

| Method | Endpoint | Auth / Guard | Minimum Role | Frontend Client Function | UI Component / Page | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **GET** | `/api/v1` | Public | None | `api.health.serviceInfo()` | `components/settings/system-health.tsx` | ✅ Integrated |
| **GET** | `/api/v1/health/live` | Public | None | `api.health.live()` | `components/settings/system-health.tsx` | ✅ Integrated |
| **GET** | `/api/v1/health/ready` | Public | None | `api.health.ready()` | `components/settings/system-health.tsx` | ✅ Integrated |
| **POST** | `/api/v1/auth/register` | Public | None | `api.auth.register(...)` | `app/login/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/auth/login` | Public | None | `api.auth.login(...)` | `app/login/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/auth/refresh` | Public | None | `api.auth.refresh(...)` | `contexts/auth-context.tsx` | ✅ Integrated |
| **POST** | `/api/v1/auth/logout` | JWT Bearer | Authenticated | `api.auth.logout(...)` | `contexts/auth-context.tsx` | ✅ Integrated |
| **GET** | `/api/v1/auth/me` | JWT Bearer | Authenticated | `api.auth.me()` | `contexts/auth-context.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations` | JWT Bearer | Authenticated | `api.organizations.create(...)` | `app/(main)/organizations/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations` | JWT Bearer | Authenticated | `api.organizations.list()` | `contexts/org-context.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/default` | JWT Bearer | Authenticated | `api.organizations.getDefault()` | `contexts/org-context.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId` | JWT Bearer + Org Guard | Member | `api.organizations.get(...)` | `components/settings/org-settings.tsx` | ✅ Integrated |
| **PATCH** | `/api/v1/organizations/:orgId` | JWT Bearer + Org Guard | `ADMIN` | `api.organizations.update(...)` | `components/settings/org-settings.tsx` | ✅ Integrated |
| **DELETE** | `/api/v1/organizations/:orgId` | JWT Bearer + Org Guard | `OWNER` | `api.organizations.delete(...)` | `components/settings/org-settings.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/members` | JWT Bearer + Org Guard | Member | `api.organizations.members.list(...)` | `components/settings/members-settings.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/members` | JWT Bearer + Org Guard | `ADMIN` | `api.organizations.members.add(...)` | `components/settings/members-settings.tsx` | ✅ Integrated |
| **PATCH** | `/api/v1/organizations/:orgId/members/:userId` | JWT Bearer + Org Guard | `ADMIN` | `api.organizations.members.changeRole(...)` | `components/settings/members-settings.tsx` | ✅ Integrated |
| **DELETE** | `/api/v1/organizations/:orgId/members/:userId` | JWT Bearer + Org Guard | `ADMIN` / Self | `api.organizations.members.remove(...)` | `components/settings/members-settings.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects` | JWT Bearer + Org Guard | `ADMIN` | `api.projects.create(...)` | `app/(main)/projects/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects` | JWT Bearer + Org Guard | Member | `api.projects.list(...)` | `app/(main)/projects/page.tsx`, `dashboard/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId` | JWT Bearer + Scope Guard | Member | `api.projects.get(...)` | `app/(main)/projects/[projectId]/page.tsx` | ✅ Integrated |
| **PATCH** | `/api/v1/organizations/:orgId/projects/:projectId` | JWT Bearer + Scope Guard | `ADMIN` | `api.projects.update(...)` | `app/(main)/projects/[projectId]/page.tsx` | ✅ Integrated |
| **DELETE** | `/api/v1/organizations/:orgId/projects/:projectId` | JWT Bearer + Scope Guard | `ADMIN` | `api.projects.delete(...)` | `app/(main)/projects/[projectId]/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/api-keys` | JWT Bearer + Scope Guard | `ADMIN` | `api.apiKeys.create(...)` | `components/settings/api-keys.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/api-keys` | JWT Bearer + Scope Guard | `VIEWER` | `api.apiKeys.list(...)` | `components/settings/api-keys.tsx`, `ingestion-setup.tsx` | ✅ Integrated |
| **DELETE** | `/api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId` | JWT Bearer + Scope Guard | `ADMIN` | `api.apiKeys.revoke(...)` | `components/settings/api-keys.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId/rotate` | JWT Bearer + Scope Guard | `ADMIN` | `api.apiKeys.rotate(...)` | `components/settings/api-keys.tsx` | ✅ Integrated |
| **POST** | `/api/v1/ingest/logs` | API Key Guard | Valid API Key | `api.ingest.logs(...)` | `components/projects/ingestion-setup.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/logs` | JWT Bearer + Scope Guard | `VIEWER` | `api.logs.query(...)` | `app/(main)/logs/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/logs/predict` | JWT Bearer + Scope Guard | `VIEWER` | `api.logs.predict(...)` | `components/logs/ai-log-tester.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/analytics/overview` | JWT Bearer + Scope Guard | `VIEWER` | `api.analytics.overview(...)` | `app/(main)/dashboard/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/anomalies` | JWT Bearer + Scope Guard | `VIEWER` | `api.anomalies.list(...)` | `app/(main)/anomalies/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/anomalies/:anomalyId/explanation` | JWT Bearer + Scope Guard | `VIEWER` | `api.anomalies.getExplanation(...)` | `components/anomalies/anomalies-table.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/incidents` | JWT Bearer + Scope Guard | `VIEWER` | `api.incidents.list(...)` | `app/(main)/incidents/page.tsx` | ✅ Integrated |
| **GET** | `/api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId` | JWT Bearer + Scope Guard | `VIEWER` | `api.incidents.get(...)` | `app/(main)/incidents/[incidentId]/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/acknowledge` | JWT Bearer + Scope Guard | `MEMBER` | `api.incidents.acknowledge(...)` | `app/(main)/incidents/[incidentId]/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/resolve` | JWT Bearer + Scope Guard | `MEMBER` | `api.incidents.resolve(...)` | `app/(main)/incidents/[incidentId]/page.tsx` | ✅ Integrated |
| **POST** | `/api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/reopen` | JWT Bearer + Scope Guard | `MEMBER` | `api.incidents.reopen(...)` | `app/(main)/incidents/[incidentId]/page.tsx` | ✅ Integrated |

---

## 3. Detailed Route Specifications

### 3.1. System & Health

#### 3.1.1. Service Information
- **Route:** `GET /api/v1`
- **Auth:** Public (`@Public()`)
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "serviceName": "ai-observability-backend",
    "environment": "development",
    "uptimeSeconds": 142.5
  }
  ```

#### 3.1.2. Liveness Check
- **Route:** `GET /api/v1/health/live`
- **Auth:** Public (`@Public()`)
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "status": "ok",
    "info": {},
    "error": {},
    "details": {}
  }
  ```

#### 3.1.3. Readiness Check
- **Route:** `GET /api/v1/health/ready`
- **Auth:** Public (`@Public()`)
- **Success Status:** `200 OK` (or `503 Service Unavailable` if unhealthy)
- **Checks:** Process Heap Memory (`< 512 MB`), Process RSS Memory (`< 1024 MB`), PostgreSQL connection, Redis connection, Kafka cluster connection.
- **Response Body (`data`):**
  ```json
  {
    "status": "ok",
    "info": {
      "memory_heap": { "status": "up" },
      "memory_rss": { "status": "up" },
      "postgres": { "status": "up" },
      "redis": { "status": "up" },
      "kafka": { "status": "up" }
    },
    "error": {},
    "details": {
      "memory_heap": { "status": "up" },
      "memory_rss": { "status": "up" },
      "postgres": { "status": "up" },
      "redis": { "status": "up" },
      "kafka": { "status": "up" }
    }
  }
  ```

---

### 3.2. Authentication (`/api/v1/auth`)

#### 3.2.1. Register User
- **Route:** `POST /api/v1/auth/register`
- **Auth:** Public (`@Public()`)
- **Success Status:** `201 Created`
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "SecurePassword123!",
    "displayName": "Jane Doe"
  }
  ```
  - `email` (string, required, valid email format)
  - `password` (string, required, 8 to 72 characters)
  - `displayName` (string, optional, max 128 characters)
- **Response Body (`data`):**
  ```json
  {
    "id": "e2293b6e-d306-4074-b5a9-d6529ea49d79",
    "email": "user@example.com",
    "displayName": "Jane Doe",
    "createdAt": "2026-11-10T09:30:00.000Z"
  }
  ```

#### 3.2.2. Login
- **Route:** `POST /api/v1/auth/login`
- **Auth:** Public (`@Public()`)
- **Success Status:** `200 OK`
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "SecurePassword123!"
  }
  ```
- **Response Body (`data`):**
  ```json
  {
    "accessToken": "eyJhbGciOi...",
    "refreshToken": "48bf4724-...",
    "user": {
      "id": "e2293b6e-d306-4074-b5a9-d6529ea49d79",
      "email": "user@example.com",
      "displayName": "Jane Doe"
    }
  }
  ```

#### 3.2.3. Refresh Access Token
- **Route:** `POST /api/v1/auth/refresh`
- **Auth:** Public (`@Public()`)
- **Success Status:** `200 OK`
- **Request Body:**
  ```json
  {
    "refreshToken": "48bf4724-..."
  }
  ```
- **Response Body (`data`):**
  ```json
  {
    "accessToken": "eyJhbGciOi...",
    "refreshToken": "a1900de3-..."
  }
  ```

#### 3.2.4. Logout
- **Route:** `POST /api/v1/auth/logout`
- **Auth:** `Bearer <accessToken>`
- **Success Status:** `204 No Content`
- **Request Body:**
  ```json
  {
    "refreshToken": "a1900de3-..."
  }
  ```

#### 3.2.5. Current User Profile
- **Route:** `GET /api/v1/auth/me`
- **Auth:** `Bearer <accessToken>`
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "id": "e2293b6e-d306-4074-b5a9-d6529ea49d79",
    "email": "user@example.com",
    "displayName": "Jane Doe",
    "emailVerifiedAt": null,
    "createdAt": "2026-11-10T09:30:00.000Z",
    "tokenVersion": 1
  }
  ```

---

### 3.3. Organizations (`/api/v1/organizations`)

#### 3.3.1. Create Organization
- **Route:** `POST /api/v1/organizations`
- **Auth:** `Bearer <accessToken>`
- **Success Status:** `201 Created`
- **Request Body:**
  ```json
  {
    "name": "Acme Corp",
    "slug": "acme-corp"
  }
  ```
  - `name`: 1 to 128 characters
  - `slug`: 1 to 64 characters, regex `^[a-z0-9-]+$`
- **Response Body (`data`):** Organization object (creator automatically becomes `OWNER`).

#### 3.3.2. List Organizations
- **Route:** `GET /api/v1/organizations`
- **Auth:** `Bearer <accessToken>`
- **Success Status:** `200 OK`
- **Response Body (`data`):** Array of Organization objects for which the user is a member (auto-provisions a `Default Organization` if user currently has 0 organizations).

#### 3.3.3. Get Default Organization
- **Route:** `GET /api/v1/organizations/default`
- **Auth:** `Bearer <accessToken>`
- **Success Status:** `200 OK`
- **Response Body (`data`):** Guaranteed Organization object for the user (existing or newly auto-provisioned).

#### 3.3.4. Get Organization by ID
- **Route:** `GET /api/v1/organizations/:orgId`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard`
- **Path Params:** `orgId` (UUID)
- **Success Status:** `200 OK`

#### 3.3.5. Update Organization
- **Route:** `PATCH /api/v1/organizations/:orgId`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID)
- **Request Body:**
  ```json
  {
    "name": "Acme Technologies Inc.",
    "slug": "acme-tech"
  }
  ```
- **Success Status:** `200 OK`

#### 3.3.6. Delete Organization
- **Route:** `DELETE /api/v1/organizations/:orgId`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard` + `RolesGuard` (`OWNER`)
- **Path Params:** `orgId` (UUID)
- **Success Status:** `204 No Content`
- **Behavior:** Only organization `OWNER` can delete. Cascades soft-delete to all child projects so no orphaned projects remain.

#### 3.3.7. List Organization Members
- **Route:** `GET /api/v1/organizations/:orgId/members`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard`
- **Path Params:** `orgId` (UUID)
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  [
    {
      "id": "c928fa14-...",
      "userId": "e2293b6e-...",
      "role": "OWNER",
      "createdAt": "2026-11-10T09:30:00.000Z"
    }
  ]
  ```

#### 3.3.8. Add Member
- **Route:** `POST /api/v1/organizations/:orgId/members`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID)
- **Request Body:**
  ```json
  {
    "userId": "f103b41e-2895-46aa-b2b9-e48f76019a12",
    "role": "MEMBER"
  }
  ```
  - `role`: `'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER'`
- **Success Status:** `201 Created`

#### 3.3.9. Update Member Role
- **Route:** `PATCH /api/v1/organizations/:orgId/members/:userId`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `userId` (UUID)
- **Request Body:**
  ```json
  {
    "role": "VIEWER"
  }
  ```
- **Success Status:** `200 OK`
- **Behavior:** `OWNER` can change any role. `ADMIN` can only manage `MEMBER` and `VIEWER`. Last remaining `OWNER` cannot be demoted.

#### 3.3.10. Remove Member
- **Route:** `DELETE /api/v1/organizations/:orgId/members/:userId`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard`
- **Path Params:** `orgId` (UUID), `userId` (UUID)
- **Success Status:** `204 No Content`
- **Behavior:** Permitted if requester is `ADMIN` / `OWNER` OR if requester is removing themselves (leaving the organization). The last remaining `OWNER` can never be removed or leave.

---

### 3.4. Projects (`/api/v1/organizations/:orgId/projects`)

#### 3.4.1. Create Project
- **Route:** `POST /api/v1/organizations/:orgId/projects`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID)
- **Ownership Invariants:** Every project must belong to an organization (`organization_id` foreign key is non-nullable). Projects track `createdBy: userId` linking the project creator.
- **Request Body:**
  ```json
  {
    "name": "Production Cluster",
    "slug": "prod-cluster",
    "description": "Primary production services and workloads"
  }
  ```
- **Success Status:** `201 Created`

#### 3.4.2. List Projects
- **Route:** `GET /api/v1/organizations/:orgId/projects`
- **Auth:** `Bearer <accessToken>` + `OrgMembershipGuard`
- **Path Params:** `orgId` (UUID)
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  [
    {
      "id": "7fa184cf-2321-4f11-8ea8-3a2adbb53ea8",
      "organizationId": "512401be-389d-482d-82d5-ccf225bb1fa3",
      "name": "Production Cluster",
      "slug": "prod-cluster",
      "description": "Primary production services and workloads",
      "status": "active",
      "createdAt": "2026-11-10T10:00:00.000Z",
      "updatedAt": "2026-11-10T10:00:00.000Z"
    }
  ]
  ```

#### 3.4.3. Get Project by ID
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard`
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Success Status:** `200 OK`

#### 3.4.4. Update Project
- **Route:** `PATCH /api/v1/organizations/:orgId/projects/:projectId`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Request Body:**
  ```json
  {
    "name": "Updated Name",
    "slug": "updated-slug",
    "description": "Updated description",
    "status": "archived"
  }
  ```
  - `status`: `'active' | 'archived'`
- **Success Status:** `200 OK`

#### 3.4.5. Delete Project
- **Route:** `DELETE /api/v1/organizations/:orgId/projects/:projectId`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Success Status:** `204 No Content`

---

### 3.5. API Keys (`/api/v1/organizations/:orgId/projects/:projectId/api-keys`)

#### 3.5.1. Generate API Key
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Request Body:**
  ```json
  {
    "name": "Ingestion Agent Key",
    "expiresAt": "2027-11-10T00:00:00.000Z"
  }
  ```
- **Success Status:** `201 Created`
- **Response Body (`data`):**
  > **Note:** The `rawKey` is only returned once during creation/rotation. The backend stores only the SHA-256 hash.
  ```json
  {
    "id": "1894d0c9-9403-4903-883a-fcba25b905f1",
    "prefix": "obs_live_",
    "name": "Ingestion Agent Key",
    "projectId": "7fa184cf-2321-4f11-8ea8-3a2adbb53ea8",
    "organizationId": "512401be-389d-482d-82d5-ccf225bb1fa3",
    "expiresAt": "2027-11-10T00:00:00.000Z",
    "createdAt": "2026-11-10T10:15:00.000Z",
    "rawKey": "obs_live_8f0a2e7c4b1d..."
  }
  ```

#### 3.5.2. List API Keys
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Success Status:** `200 OK`
- **Response Body (`data`):** Array of API keys with hashes and raw secrets omitted (`id`, `prefix`, `name`, `projectId`, `organizationId`, `expiresAt`, `lastUsedAt`, `revokedAt`, `createdBy`, `createdAt`).

#### 3.5.3. Revoke API Key
- **Route:** `DELETE /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `apiKeyId` (UUID)
- **Success Status:** `204 No Content`

#### 3.5.4. Rotate API Key
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId/rotate`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`ADMIN`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `apiKeyId` (UUID)
- **Success Status:** `201 Created`
- **Response Body (`data`):** Returns new key metadata and the newly generated `rawKey`.

---

### 3.6. Telemetry Ingestion (`/api/v1/ingest`)

#### 3.6.1. Ingest Batch of Logs
- **Route:** `POST /api/v1/ingest/logs`
- **Auth:** `x-api-key: <rawKey>` (via `ApiKeyGuard`)
- **Success Status:** `202 Accepted`
- **Request Body:**
  ```json
  {
    "logs": [
      {
        "timestamp": "2026-11-10T10:30:00.000Z",
        "level": "error",
        "message": "Connection to payment gateway timed out after 5000ms",
        "service": "billing-service",
        "traceId": "trace-918237198",
        "spanId": "span-102938",
        "attributes": {
          "retryCount": 3,
          "host": "ip-10-0-12-4"
        }
      }
    ]
  }
  ```
  - `logs`: Array between 1 and 100 items.
  - `level`: Case-insensitive (`debug`, `info`, `warn`, `warning`, `error`, `fatal`, `critical`, `panic`).
  - `message`: String up to 8192 characters.
  - `service`, `traceId`, `spanId`: Optional strings.
  - `attributes`: Optional key-value object.
- **Response Body (`data`):**
  ```json
  {
    "accepted": 1,
    "rejected": 0
  }
  ```

---

### 3.7. Telemetry Query & Log Predictions (`/api/v1/organizations/:orgId/projects/:projectId/logs`)

#### 3.7.1. Query Logs
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/logs`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Query Parameters:**
  | Parameter | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `from` | ISO8601 string | No | Start timestamp filter |
  | `to` | ISO8601 string | No | End timestamp filter |
  | `level` | string | No | `debug` \| `info` \| `warn` \| `error` \| `fatal` |
  | `service` | string | No | Filter by service name (max 64 chars) |
  | `traceId` | string | No | Distributed trace ID (max 128 chars) |
  | `spanId` | string | No | Trace span ID (max 128 chars) |
  | `search` | string | No | Substring / full-text search (max 256 chars) |
  | `cursor` | string | No | Pagination cursor token |
  | `limit` | integer | No | 1 to 100 (Default: 50) |
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "items": [
      {
        "id": "3194a0d9-...",
        "timestamp": "2026-11-10T10:30:00.000Z",
        "level": "error",
        "service": "billing-service",
        "message": "Connection to payment gateway timed out after 5000ms",
        "traceId": "trace-918237198",
        "spanId": "span-102938",
        "attributes": { "retryCount": 3 }
      }
    ],
    "nextCursor": "eyJsYXN0SWQiOi..."
  }
  ```

#### 3.7.2. Real-Time Log Classification
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/logs/predict`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Request Body:**
  ```json
  {
    "message": "Connection failed with code 504 Gateway Timeout"
  }
  ```
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "classification": "ERROR",
    "confidence": 0.9842,
    "latencyMs": 4
  }
  ```

---

### 3.8. Telemetry Analytics (`/api/v1/organizations/:orgId/projects/:projectId/analytics`)

#### 3.8.1. Analytics Overview
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/analytics/overview`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Query Parameters:**
  | Parameter | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `from` | ISO8601 string | No | Window start (defaults to 24h ago) |
  | `to` | ISO8601 string | No | Window end (defaults to now) |
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "from": "2026-11-09T10:30:00.000Z",
    "to": "2026-11-10T10:30:00.000Z",
    "totalLogs": 128450,
    "levels": {
      "debug": 21000,
      "info": 95000,
      "warn": 10200,
      "error": 2150,
      "fatal": 100
    },
    "errorRate": 0.0175,
    "services": [
      {
        "service": "auth-service",
        "count": 42000,
        "errorCount": 350
      },
      {
        "service": "billing-service",
        "count": 18200,
        "errorCount": 920
      }
    ],
    "timeline": [
      {
        "timestamp": "2026-11-10T09:00:00.000Z",
        "count": 5200,
        "errorCount": 85
      }
    ]
  }
  ```

---

### 3.9. Anomalies & AI Explanations (`/api/v1/organizations/:orgId/projects/:projectId/anomalies`)

#### 3.9.1. Query Anomalies
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Query Parameters:**
  | Parameter | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `from` | ISO8601 string | No | Window start |
  | `to` | ISO8601 string | No | Window end |
  | `metric` | string | No | `log_volume` \| `error_rate` |
  | `severity` | string | No | `medium` \| `high` \| `critical` |
  | `direction` | string | No | `spike` \| `drop` |
  | `cursor` | string | No | Pagination cursor token |
  | `limit` | integer | No | 1 to 100 (Default: 50) |
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "items": [
      {
        "anomalyId": "anom_908f10...",
        "timestamp": "2026-11-10T10:15:00.000Z",
        "metric": "error_rate",
        "value": 0.185,
        "baselineMean": 0.018,
        "baselineStdDev": 0.004,
        "zScore": 41.75,
        "direction": "spike",
        "severity": "critical",
        "reason": "Sudden 10x surge in error rate across billing-service"
      }
    ],
    "anomalies": [ ...duplicate alias for frontend compatibility ],
    "nextCursor": null,
    "from": "2026-11-10T00:00:00.000Z",
    "to": "2026-11-10T10:30:00.000Z",
    "bucketSize": 60
  }
  ```

#### 3.9.2. Anomaly AI Root-Cause Explanation
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies/:anomalyId/explanation`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `anomalyId` (string)
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "anomaly": {
      "anomalyId": "anom_908f10...",
      "timestamp": "2026-11-10T10:15:00.000Z",
      "metric": "error_rate",
      "value": 0.185,
      "baselineMean": 0.018,
      "baselineStdDev": 0.004,
      "zScore": 41.75,
      "direction": "spike",
      "severity": "critical",
      "reason": "Sudden 10x surge in error rate across billing-service"
    },
    "explanation": "### Root Cause Analysis\nBetween 10:14 and 10:16 UTC, billing-service experienced 504 Gateway Timeout errors when communicating with Stripe API. Database connection pool reached 100% saturation due to pending HTTP connections.\n\n### Suggested Actions\n- Verify upstream Stripe API operational status.\n- Review connection timeout thresholds on billing-service."
  }
  ```

---

### 3.10. Incidents (`/api/v1/organizations/:orgId/projects/:projectId/incidents`)

#### 3.10.1. List Incidents
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/incidents`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID)
- **Query Parameters:**
  | Parameter | Type | Required | Description |
  | :--- | :--- | :--- | :--- |
  | `from` | ISO8601 string | No | Window start |
  | `to` | ISO8601 string | No | Window end |
  | `status` | string | No | `OPEN` \| `ACKNOWLEDGED` \| `RESOLVED` |
  | `severity` | string | No | `MEDIUM` \| `HIGH` \| `CRITICAL` |
  | `cursor` | string | No | Pagination cursor token |
  | `limit` | integer | No | 1 to 100 (Default: 50) |
- **Success Status:** `200 OK`
- **Response Body (`data`):**
  ```json
  {
    "items": [
      {
        "id": "893fa1b0-4e89-408a-b8cb-16c87aa3918a",
        "organizationId": "512401be-389d-482d-82d5-ccf225bb1fa3",
        "projectId": "7fa184cf-2321-4f11-8ea8-3a2adbb53ea8",
        "title": "High error rate detected in billing-service",
        "description": "Error rate surged above 15% threshold for 3 consecutive minutes",
        "status": "OPEN",
        "severity": "CRITICAL",
        "metric": "error_rate",
        "direction": "spike",
        "startedAt": "2026-11-10T10:15:00.000Z",
        "lastSeenAt": "2026-11-10T10:18:00.000Z",
        "anomalyCount": 4,
        "resolvedAt": null,
        "acknowledgedAt": null,
        "acknowledgedBy": null,
        "resolvedBy": null,
        "createdAt": "2026-11-10T10:15:10.000Z",
        "updatedAt": "2026-11-10T10:18:05.000Z"
      }
    ],
    "nextCursor": null
  }
  ```

#### 3.10.2. Get Incident by ID
- **Route:** `GET /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`VIEWER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `incidentId` (UUID)
- **Success Status:** `200 OK`
- **Response Body (`data`):** Single Incident object.

#### 3.10.3. Acknowledge Incident
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/acknowledge`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`MEMBER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `incidentId` (UUID)
- **Success Status:** `201 Created`
- **Response Body (`data`):** Incident object with `status: "ACKNOWLEDGED"`, `acknowledgedAt: <ISO>`, `acknowledgedBy: <userId>`.

#### 3.10.4. Resolve Incident
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/resolve`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`MEMBER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `incidentId` (UUID)
- **Success Status:** `201 Created`
- **Response Body (`data`):** Incident object with `status: "RESOLVED"`, `resolvedAt: <ISO>`, `resolvedBy: <userId>`.

#### 3.10.5. Reopen Incident
- **Route:** `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/reopen`
- **Auth:** `Bearer <accessToken>` + `ProjectScopeGuard` + `RolesGuard` (`MEMBER`)
- **Path Params:** `orgId` (UUID), `projectId` (UUID), `incidentId` (UUID)
- **Success Status:** `201 Created`
- **Response Body (`data`):** Incident object restored to `status: "OPEN"`.

---

## 4. Complementary Frontend & External Endpoints

### 4.1. Next.js App Router Internal API Route
- **Route:** `POST /api/predict`
- **File:** `apps/frontend/app/api/predict/route.ts`
- **Description:** Server-side proxy route that forwards log messages directly to the Python FastAPI ML inference service (`ML_SERVICE_URL || "http://localhost:8000"`).
- **Request Body:** `{ "message": "Log message string" }`
- **Response:** `{ "classification": "ERROR" | "NON_ERROR", "confidence": number, "latencyMs": number }`

### 4.2. Real-Time WebSocket Channel
- **URL:** `ws://localhost:4000/live` (configurable via `NEXT_PUBLIC_WS_URL`)
- **Client Hook:** `apps/frontend/hooks/useWebSocket.ts`
- **Payload Structure:**
  ```json
  {
    "type": "telemetry:log" | "telemetry:anomaly" | "incident:update",
    "payload": { ... }
  }
  ```
- **Connection Features:** Auto-exponential backoff reconnection, custom event type subscriptions, connection state tracking (`CONNECTING`, `OPEN`, `CLOSING`, `CLOSED`, `ERROR`).

---

## 5. Frontend Integration Status & Audit

All 36 backend endpoints are **100% integrated** across both the typed client library (`apps/frontend/lib/api-client.ts`) and the interactive user interface:

1. **System & Health (3/3):** Real-time health polling and infrastructure status displays in [`SystemHealth`](apps/frontend/components/settings/system-health.tsx).
2. **Authentication (5/5):** Complete session lifecycle management in [`LoginPage`](apps/frontend/app/login/page.tsx) and [`AuthProvider`](apps/frontend/contexts/auth-context.tsx).
3. **Organizations (8/8):** Creation, tenant switching, role modifications, member management, and single-org detail lookups in [`OrgSettings`](apps/frontend/components/settings/org-settings.tsx) and [`MembersSettings`](apps/frontend/components/settings/members-settings.tsx).
4. **Projects (5/5):** Creation, navigation, project settings updates (name, slug, description, lifecycle status), and safe deletion in [`ProjectDetailPage`](apps/frontend/app/(main)/projects/[projectId]/page.tsx).
5. **API Keys (4/4):** Scoped key creation, one-time secret revelation, rotation, and revocation in [`ApiKeysSettings`](apps/frontend/components/settings/api-keys.tsx).
6. **Ingestion (1/1):** Interactive test event generator and code snippet generator in [`IngestionSetup`](apps/frontend/components/projects/ingestion-setup.tsx).
7. **Telemetry Query & ML (2/2):** Multi-filter log exploration with cursor pagination in [`LogsPage`](apps/frontend/app/(main)/logs/page.tsx) and real-time log error prediction in [`AiLogTester`](apps/frontend/components/logs/ai-log-tester.tsx).
8. **Telemetry Analytics (1/1):** Aggregated metrics, error rate trends, and service breakdowns in [`DashboardPage`](apps/frontend/app/(main)/dashboard/page.tsx).
9. **Anomalies & AI Explanations (2/2):** Z-score deviation anomaly browser in [`AnomaliesPage`](apps/frontend/app/(main)/anomalies/page.tsx) and on-demand Gemini AI root-cause analysis in [`AnomaliesTable`](apps/frontend/components/anomalies/anomalies-table.tsx).
10. **Incidents (5/5):** Incident tracking, details view, and workflow actions (acknowledge, resolve, reopen) in [`IncidentDetailPage`](apps/frontend/app/(main)/incidents/[incidentId]/page.tsx).


