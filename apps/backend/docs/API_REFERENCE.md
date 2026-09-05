# AI Observability Platform - Backend API Reference & Usage Guide

> **Base URL**: `http://localhost:4000/api/v1` (Default port `4000`, configurable via `PORT`)  
> **Global Prefix**: `/api`  
> **API Version**: `v1` (URI versioned: `/api/v1/...`)

---

## Table of Contents

1. [Response Envelope & Error Handling](#response-envelope--error-handling)
2. [Authentication & Authorization](#authentication--authorization)
3. [System & Health](#1-system--health)
4. [Authentication (`/auth`)](#2-authentication-auth)
5. [Organizations (`/organizations`)](#3-organizations-organizations)
6. [Organization Members (`/organizations/:orgId/members`)](#4-organization-members-organizationsorgidmembers)
7. [Projects (`/organizations/:orgId/projects`)](#5-projects-organizationsorgidprojects)
8. [Project API Keys (`/organizations/:orgId/projects/:projectId/api-keys`)](#6-project-api-keys-organizationsorgidprojectsprojectidapi-keys)
9. [Telemetry Ingestion (`/ingest`)](#7-telemetry-ingestion-ingest)
10. [Telemetry Querying (`/organizations/:orgId/projects/:projectId/logs`)](#8-telemetry-querying-organizationsorgidprojectsprojectidlogs)
11. [Telemetry Analytics (`/organizations/:orgId/projects/:projectId/analytics`)](#9-telemetry-analytics-organizationsorgidprojectsprojectidanalytics)
12. [Telemetry Anomalies & AI Root Cause (`/organizations/:orgId/projects/:projectId/anomalies`)](#10-telemetry-anomalies--ai-root-cause-organizationsorgidprojectsprojectidanomalies)
13. [Incidents Management (`/organizations/:orgId/projects/:projectId/incidents`)](#11-incidents-management-organizationsorgidprojectsprojectidincidents)
14. [Full End-to-End Workflow Example (cURL)](#12-full-end-to-end-workflow-example-curl)

---

## Response Envelope & Error Handling

All controller responses pass through standard NestJS global interceptors and exception filters.

### Success Envelope (`200 OK`, `201 Created`, `202 Accepted`)
```json
{
  "success": true,
  "data": { ... },
  "message": ""
}
```

### Error Envelope (`400`, `401`, `403`, `404`, `500`, etc.)
```json
{
  "success": false,
  "data": null,
  "message": "Human readable error description",
  "error": { ... }
}
```

---

## Authentication & Authorization

The platform supports two distinct authentication schemes:

### 1. User JWT Bearer Token (Management & Queries)
Used for all web app and API consumer interactions (organizations, projects, log search, analytics, incidents).
- **Header**: `Authorization: Bearer <access_token>`
- **Hierarchy & Roles**:
  - `OWNER` (Level 4): Full organization control, delete organization, member role management.
  - `ADMIN` (Level 3): Manage projects, API keys, add/remove members (except owners/admins).
  - `MEMBER` (Level 2): Read projects/logs, acknowledge, resolve, and reopen incidents.
  - `VIEWER` (Level 1): Read-only access to projects, logs, analytics, anomalies, incidents.

### 2. Ingestion API Key (Telemetry SDKs & Agents)
Used solely for submitting high-throughput telemetry logs to `/api/v1/ingest/logs`.
- **Header**: `x-api-key: ak_<base64_secret>` OR `Authorization: Bearer ak_<base64_secret>`
- **Format**: Starts with `ak_` prefix.

---

## 1. System & Health

### 1.1 Service Info
Returns the running service name, active environment, and process uptime.

- **Method / Route**: `GET /api/v1`
- **Auth**: Public
- **Response**:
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

### 1.2 Liveness Probe
Checks if the Node.js process is alive. Deliberately decoupled from external infrastructure.

- **Method / Route**: `GET /api/v1/health/live`
- **Auth**: Public
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "info": {},
    "error": {},
    "details": {}
  },
  "message": ""
}
```

### 1.3 Readiness Probe
Verifies connectivity to dependencies (Supabase/PostgreSQL, Redis, Kafka broker cluster) and ensures process memory is within safety ceilings.

- **Method / Route**: `GET /api/v1/health/ready`
- **Auth**: Public
- **Response (`200 OK`)**:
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

## 2. Authentication (`/auth`)

### 2.1 Register User
Creates a new user account with hashed password credentials.

- **Method / Route**: `POST /api/v1/auth/register`
- **Auth**: Public
- **Request Body**:
```json
{
  "email": "developer@example.com",
  "password": "Password123!",
  "displayName": "Alex Dev"
}
```
| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `email` | `string` | Yes | Valid email address format |
| `password` | `string` | Yes | Min 8 chars, Max 72 chars |
| `displayName` | `string` | No | Max 128 chars |

- **Response (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
    "email": "developer@example.com",
    "displayName": "Alex Dev",
    "createdAt": "2026-09-04T06:00:00.000Z"
  },
  "message": ""
}
```

### 2.2 Login User
Authenticates credentials and returns a short-lived access token along with a rotation refresh token.

- **Method / Route**: `POST /api/v1/auth/login`
- **Auth**: Public
- **Request Body**:
```json
{
  "email": "developer@example.com",
  "password": "Password123!"
}
```
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOi...",
    "refreshToken": "7f8b9e...",
    "user": {
      "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
      "email": "developer@example.com",
      "displayName": "Alex Dev"
    }
  },
  "message": ""
}
```

### 2.3 Refresh Token
Exchange an existing refresh token for a brand new access token and rotated refresh token.

- **Method / Route**: `POST /api/v1/auth/refresh`
- **Auth**: Public
- **Request Body**:
```json
{
  "refreshToken": "7f8b9e..."
}
```
- **Response (`200 OK`)**:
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

### 2.4 Logout
Revokes the provided refresh token session.

- **Method / Route**: `POST /api/v1/auth/logout`
- **Auth**: `Bearer <access_token>`
- **Request Body**:
```json
{
  "refreshToken": "a1b2c3..."
}
```
- **Response**: `204 No Content`

### 2.5 Current User Profile (`me`)
Fetches the authenticated user profile.

- **Method / Route**: `GET /api/v1/auth/me`
- **Auth**: `Bearer <access_token>`
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "id": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
    "email": "developer@example.com",
    "displayName": "Alex Dev",
    "emailVerifiedAt": null,
    "createdAt": "2026-09-04T06:00:00.000Z",
    "tokenVersion": 1
  },
  "message": ""
}
```

---

## 3. Organizations (`/organizations`)

### 3.1 Create Organization
Creates a new organization. The creator is automatically assigned the `OWNER` role.

- **Method / Route**: `POST /api/v1/organizations`
- **Auth**: `Bearer <access_token>`
- **Request Body**:
```json
{
  "name": "Acme Corp",
  "slug": "acme-corp"
}
```
| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `name` | `string` | Yes | 1 - 128 chars |
| `slug` | `string` | Yes | 1 - 64 chars, regex `^[a-z0-9-]+$` |

- **Response (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
    "name": "Acme Corp",
    "slug": "acme-corp",
    "createdAt": "2026-09-04T06:10:00.000Z",
    "updatedAt": "2026-09-04T06:10:00.000Z"
  },
  "message": ""
}
```

### 3.2 List My Organizations
Returns all organizations the authenticated user is a member of.

- **Method / Route**: `GET /api/v1/organizations`
- **Auth**: `Bearer <access_token>`
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "name": "Acme Corp",
      "slug": "acme-corp",
      "role": "OWNER"
    }
  ],
  "message": ""
}
```

### 3.3 Get Organization
Fetches organization metadata.

- **Method / Route**: `GET /api/v1/organizations/:orgId`
- **Auth**: `Bearer <access_token>` (Requires membership in organization)
- **Params**: `orgId` (UUID)
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "id": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
    "name": "Acme Corp",
    "slug": "acme-corp",
    "createdAt": "2026-09-04T06:10:00.000Z",
    "updatedAt": "2026-09-04T06:10:00.000Z"
  },
  "message": ""
}
```

### 3.4 Update Organization
Updates organization name or slug.

- **Method / Route**: `PATCH /api/v1/organizations/:orgId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID)
- **Request Body**:
```json
{
  "name": "Acme Global",
  "slug": "acme-global"
}
```
- **Response (`200 OK`)**: Updated organization object.

---

## 4. Organization Members (`/organizations/:orgId/members`)

### 4.1 Add Member
Invites/adds a registered user into the organization.

- **Method / Route**: `POST /api/v1/organizations/:orgId/members`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID)
- **Request Body**:
```json
{
  "userId": "9a61ce58-6927-4638-b7e6-123456789abc",
  "role": "MEMBER"
}
```
| Field | Type | Allowed Values |
| :--- | :--- | :--- |
| `userId` | `string` (UUID) | ID of registered user |
| `role` | `string` | `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` |

- **Response (`201 Created`)**:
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

### 4.2 List Members
- **Method / Route**: `GET /api/v1/organizations/:orgId/members`
- **Auth**: `Bearer <access_token>` (Requires any role in organization)
- **Params**: `orgId` (UUID)
- **Response (`200 OK`)**: Array of members with `userId`, `email`, `displayName`, and `role`.

### 4.3 Change Member Role
- **Method / Route**: `PATCH /api/v1/organizations/:orgId/members/:userId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID), `userId` (UUID)
- **Request Body**:
```json
{
  "role": "VIEWER"
}
```
- **Response (`200 OK`)**: Updated member object.

### 4.4 Remove Member
- **Method / Route**: `DELETE /api/v1/organizations/:orgId/members/:userId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID), `userId` (UUID)
- **Response**: `204 No Content`

---

## 5. Projects (`/organizations/:orgId/projects`)

### 5.1 Create Project
- **Method / Route**: `POST /api/v1/organizations/:orgId/projects`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID)
- **Request Body**:
```json
{
  "name": "Payment Service",
  "slug": "payment-service",
  "description": "Handles Stripe and PayPal webhooks"
}
```
| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `name` | `string` | Yes | 1 - 128 chars |
| `slug` | `string` | Yes | 1 - 64 chars, regex `^[a-z0-9-]+$` |
| `description` | `string` | No | Max 512 chars |

- **Response (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
    "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
    "name": "Payment Service",
    "slug": "payment-service",
    "description": "Handles Stripe and PayPal webhooks",
    "status": "active",
    "createdAt": "2026-09-04T06:20:00.000Z",
    "updatedAt": "2026-09-04T06:20:00.000Z"
  },
  "message": ""
}
```

### 5.2 List Projects
- **Method / Route**: `GET /api/v1/organizations/:orgId/projects`
- **Auth**: `Bearer <access_token>` (Requires org membership)
- **Params**: `orgId` (UUID)
- **Response (`200 OK`)**: Array of projects.

### 5.3 Get Project Details
- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires org membership)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Response (`200 OK`)**: Project entity.

### 5.4 Update Project
- **Method / Route**: `PATCH /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Request Body**:
```json
{
  "name": "Payments Core",
  "status": "active"
}
```
*(Status can be `"active"` or `"archived"`).*

### 5.5 Delete Project
- **Method / Route**: `DELETE /api/v1/organizations/:orgId/projects/:projectId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Response**: `204 No Content`

---

## 6. Project API Keys (`/organizations/:orgId/projects/:projectId/api-keys`)

API keys are required to send telemetry events into the ingestion pipeline.

### 6.1 Create Ingestion API Key
> **Important**: The `rawKey` is displayed **exactly once** in this response and is never stored on the server (only a SHA-256 hash is kept). Save it securely.

- **Method / Route**: `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Request Body**:
```json
{
  "name": "Production Ingestion Key",
  "expiresAt": "2027-01-01T00:00:00.000Z"
}
```
| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `name` | `string` | Yes | 1 - 64 chars, alphanumeric with spaces/dashes/underscores |
| `expiresAt` | `string` (ISO 8601) | No | Optional expiry date |

- **Response (`201 Created`)**:
```json
{
  "success": true,
  "data": {
    "id": "18f8c9ec-cfad-4e58-944e-128a1c97a522",
    "prefix": "ak_live_",
    "name": "Production Ingestion Key",
    "projectId": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
    "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
    "expiresAt": "2027-01-01T00:00:00.000Z",
    "createdAt": "2026-09-04T06:25:00.000Z",
    "rawKey": "ak_live_7d8e9f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e0f2a4b6c8d1e"
  },
  "message": ""
}
```

### 6.2 List Project API Keys
Lists existing keys with prefixes and metadata. Raw secrets and hashes are never exposed.

- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/api-keys`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": [
    {
      "id": "18f8c9ec-cfad-4e58-944e-128a1c97a522",
      "prefix": "ak_live_",
      "name": "Production Ingestion Key",
      "projectId": "e4589d9b-b6d3-49d7-843d-0d674c3eef5e",
      "organizationId": "3d37a858-a5ec-4b71-bc01-94eb827a5182",
      "expiresAt": "2027-01-01T00:00:00.000Z",
      "lastUsedAt": "2026-09-04T06:26:10.000Z",
      "revokedAt": null,
      "createdBy": "c1f7b0f6-281b-4d7a-8b89-63529321e8e2",
      "createdAt": "2026-09-04T06:25:00.000Z"
    }
  ],
  "message": ""
}
```

### 6.3 Rotate API Key
Immediately revokes the previous key and issues a new `rawKey` under the same configuration.

- **Method / Route**: `POST /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId/rotate`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Response (`200 OK`)**: New key object including the new `rawKey`.

### 6.4 Revoke API Key
Deactivates an API key immediately.

- **Method / Route**: `DELETE /api/v1/organizations/:orgId/projects/:projectId/api-keys/:apiKeyId`
- **Auth**: `Bearer <access_token>` (Requires `ADMIN` or `OWNER` role)
- **Response**: `204 No Content`

---

## 7. Telemetry Ingestion (`/ingest`)

High-throughput endpoint for applications to ingest structured logs. Events are buffered and pushed into the Kafka ingestion topic.

### 7.1 Ingest Logs
- **Method / Route**: `POST /api/v1/ingest/logs`
- **Auth**: `x-api-key: ak_...` OR `Authorization: Bearer ak_...`
- **Status Code**: `202 Accepted`
- **Request Body**:
```json
{
  "logs": [
    {
      "timestamp": "2026-09-04T06:30:00.000Z",
      "level": "error",
      "message": "Database query timeout on table orders",
      "service": "orders-service",
      "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
      "spanId": "00f067aa0ba902b7",
      "attributes": {
        "queryDurationMs": 5200,
        "region": "us-east-1",
        "retryCount": 3
      }
    },
    {
      "level": "info",
      "message": "User session authenticated",
      "service": "auth-service"
    }
  ]
}
```

#### Field Specifications (`logs` array, 1 - 100 items per request):
| Field | Type | Required | Details |
| :--- | :--- | :--- | :--- |
| `timestamp` | `string` (ISO 8601) | No | Defaults to current server ingestion time if omitted |
| `level` | `string` | Yes | Allowed: `debug`, `info`, `warn`, `warning`, `error`, `fatal`, `critical`, `panic` |
| `message` | `string` | Yes | Max 8,192 characters |
| `service` | `string` | No | Max 128 characters |
| `traceId` | `string` | No | Max 64 characters (OpenTelemetry distributed trace ID) |
| `spanId` | `string` | No | Max 64 characters (OpenTelemetry span ID) |
| `attributes` | `object` | No | Arbitrary JSON metadata |

- **Response (`202 Accepted`)**:
```json
{
  "success": true,
  "data": {
    "accepted": 2,
    "ingestionId": "1b0ecf72-97b4-4e2a-bb33-4f2766029302"
  },
  "message": ""
}
```

---

## 8. Telemetry Querying (`/organizations/:orgId/projects/:projectId/logs`)

### 8.1 Query Logs
Perform fast, indexed log search with cursor pagination and multiple filters.

- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/logs`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Query Parameters**:

| Query Param | Type | Default | Constraints / Description |
| :--- | :--- | :--- | :--- |
| `from` | `string` (ISO 8601) | 24h ago | Start time. Window between `from` and `to` cannot exceed 30 days. |
| `to` | `string` (ISO 8601) | `now` | End time. Must be greater than `from`. |
| `level` | `string` | All | Filter by level: `debug`, `info`, `warn`, `error`, `fatal` |
| `service` | `string` | All | Filter by service name (max 64 chars) |
| `traceId` | `string` | All | Exact match trace ID (max 128 chars) |
| `spanId` | `string` | All | Exact match span ID (max 128 chars) |
| `search` | `string` | All | Substring/text match against message (max 256 chars) |
| `limit` | `integer` | `50` | Min 1, Max 100 items per page |
| `cursor` | `string` | None | Opaque pagination cursor returned by previous page |

- **Example Request**:
```http
GET /api/v1/organizations/3d37a858-a5ec-4b71-bc01-94eb827a5182/projects/e4589d9b-b6d3-49d7-843d-0d674c3eef5e/logs?level=error&service=orders-service&limit=25
Authorization: Bearer <access_token>
```

- **Response (`200 OK`)**:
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
        "message": "Database query timeout on table orders",
        "service": "orders-service",
        "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
        "spanId": "00f067aa0ba902b7",
        "attributes": {
          "queryDurationMs": 5200,
          "region": "us-east-1",
          "retryCount": 3
        }
      }
    ],
    "nextCursor": "ZXlKaGJHY2lPaUpTVXpVeE1pSXNJblI1Y0NJNklrcFhWQ0o5..."
  },
  "message": ""
}
```

---

## 9. Telemetry Analytics (`/organizations/:orgId/projects/:projectId/analytics`)

### 9.1 Analytics Overview
Provides aggregated metrics over a requested time window (max 30 days): total log volume, error rates, level breakdown, per-service breakdown, and time-series histogram buckets.

- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/analytics/overview`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Query Parameters**:
  - `from` *(optional, ISO 8601, defaults to 24 hours ago)*
  - `to` *(optional, ISO 8601, defaults to now)*
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "from": "2026-09-03T06:30:00.000Z",
    "to": "2026-09-04T06:30:00.000Z",
    "totalLogs": 14520,
    "levels": {
      "debug": 3200,
      "info": 10500,
      "warn": 620,
      "error": 190,
      "fatal": 10
    },
    "errorRate": 0.01377,
    "services": [
      {
        "service": "orders-service",
        "count": 8200,
        "errorCount": 150
      },
      {
        "service": "auth-service",
        "count": 6320,
        "errorCount": 50
      }
    ],
    "timeline": [
      {
        "timestamp": "2026-09-04T05:00:00.000Z",
        "count": 1200,
        "errorCount": 8
      },
      {
        "timestamp": "2026-09-04T06:00:00.000Z",
        "count": 1350,
        "errorCount": 142
      }
    ]
  },
  "message": ""
}
```

---

## 10. Telemetry Anomalies & AI Root Cause (`/organizations/:orgId/projects/:projectId/anomalies`)

### 10.1 List Detected Anomalies
Retrieves statistical anomalies flagged by background detection workers (Z-score spikes or drops in log volume or error rates).

- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Query Parameters**:
  - `from` *(optional, ISO 8601)*
  - `to` *(optional, ISO 8601)*
  - `metric` *(optional: `"log_volume"`, `"error_rate"`)*
  - `severity` *(optional: `"medium"`, `"high"`, `"critical"`)*
  - `direction` *(optional: `"spike"`, `"drop"`)*
  - `cursor` *(optional, string)*
  - `limit` *(optional, integer 1-100, default 50)*

- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "anomalyId": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
        "timestamp": "2026-09-04T06:00:00.000Z",
        "metric": "error_rate",
        "value": 0.105,
        "baselineMean": 0.012,
        "baselineStdDev": 0.004,
        "zScore": 23.25,
        "direction": "spike",
        "severity": "critical",
        "reason": "Error rate spiked to 10.5% (z-score: 23.25)"
      }
    ],
    "nextCursor": null,
    "from": "2026-09-03T06:00:00.000Z",
    "to": "2026-09-04T06:00:00.000Z",
    "bucketSize": "1h"
  },
  "message": ""
}
```

### 10.2 Get AI Root Cause Explanation
Requests the AI explanation engine (backed by Gemini / Google Cloud AI) to correlate contextual logs, errors, traces, and service breakdowns around the anomaly window and deliver an intelligible RCA.

- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/anomalies/:anomalyId/explanation`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Params**: `orgId` (UUID), `projectId` (UUID), `anomalyId` (64-char hex string)
- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "anomaly": {
      "anomalyId": "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
      "timestamp": "2026-09-04T06:00:00.000Z",
      "metric": "error_rate",
      "value": 0.105,
      "baselineMean": 0.012,
      "baselineStdDev": 0.004,
      "zScore": 23.25,
      "direction": "spike",
      "severity": "critical",
      "reason": "Error rate spiked to 10.5% (z-score: 23.25)"
    },
    "explanation": {
      "summary": "Sudden surge in database timeout errors originating from orders-service following slow query execution on the orders table.",
      "observed": [
        "Error rate increased from 1.2% to 10.5% at 06:00 UTC",
        "142 database timeout exceptions within 10 minutes"
      ],
      "likelyCauses": [
        "PostgreSQL connection pool exhaustion",
        "Missing index or lock contention during concurrent order writes"
      ],
      "affectedServices": [
        "orders-service",
        "payment-gateway"
      ],
      "evidence": [
        "Database query timeout on table orders (queryDurationMs > 5000)",
        "Correlation in traceId 4bf92f3577b34da6a3ce929d0e0e4736"
      ],
      "recommendedChecks": [
        "Inspect pg_stat_activity for lock blocking processes",
        "Verify database connection pool limits in backend config"
      ],
      "confidence": "high"
    }
  },
  "message": ""
}
```

---

## 11. Incidents Management (`/organizations/:orgId/projects/:projectId/incidents`)

Incident lifecycles are tracked automatically from anomalies or manual escalation.

### 11.1 List Incidents
- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/incidents`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Params**: `orgId` (UUID), `projectId` (UUID)
- **Query Parameters**:
  - `status` *(optional: `"OPEN"`, `"ACKNOWLEDGED"`, `"RESOLVED"`)*
  - `severity` *(optional: `"MEDIUM"`, `"HIGH"`, `"CRITICAL"`)*
  - `from` *(optional, ISO 8601)*
  - `to` *(optional, ISO 8601)*
  - `limit` *(optional, integer 1-100, default 50)*
  - `cursor` *(optional, string)*

- **Response (`200 OK`)**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "2d9b6264-7fc1-4601-b663-e5d8b74681c0",
        "title": "Error Rate Spike in orders-service",
        "description": "Error rate exceeded 10% threshold",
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

### 11.2 Get Incident Details
- **Method / Route**: `GET /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId`
- **Auth**: `Bearer <access_token>` (Requires `VIEWER` or higher)
- **Response (`200 OK`)**: Single `IncidentDto` object.

### 11.3 Acknowledge Incident
Sets status to `ACKNOWLEDGED` and timestamps `acknowledgedAt`.

- **Method / Route**: `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/acknowledge`
- **Auth**: `Bearer <access_token>` (Requires `MEMBER`, `ADMIN`, or `OWNER` role)
- **Response (`200 OK`)**: Updated incident object.

### 11.4 Resolve Incident
Sets status to `RESOLVED` and timestamps `resolvedAt`.

- **Method / Route**: `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/resolve`
- **Auth**: `Bearer <access_token>` (Requires `MEMBER`, `ADMIN`, or `OWNER` role)
- **Response (`200 OK`)**: Updated incident object.

### 11.5 Reopen Incident
Reopens an incident back to `OPEN` status.

- **Method / Route**: `POST /api/v1/organizations/:orgId/projects/:projectId/incidents/:incidentId/reopen`
- **Auth**: `Bearer <access_token>` (Requires `MEMBER`, `ADMIN`, or `OWNER` role)
- **Response (`200 OK`)**: Updated incident object.

---

## 12. Full End-to-End Workflow Example (cURL)

Below is a complete script demonstrating how to register, create an organization, create a project, generate an API key, ingest telemetry logs, and query them back.

```bash
# Set base endpoint
BASE_URL="http://localhost:4000/api/v1"

# 1. Register user
REGISTER_RES=$(curl -s -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"lead@example.com","password":"Password123!","displayName":"Lead Engineer"}')
echo "$REGISTER_RES"

# 2. Login & extract token
LOGIN_RES=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"lead@example.com","password":"Password123!"}')
JWT_TOKEN=$(echo "$LOGIN_RES" | grep -o '"accessToken":"[^"]*' | cut -d'"' -f4)

# 3. Create an organization
ORG_RES=$(curl -s -X POST "$BASE_URL/organizations" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Cloud Native Labs","slug":"cloud-native-labs"}')
ORG_ID=$(echo "$ORG_RES" | grep -o '"id":"[^"]*' | head -n 1 | cut -d'"' -f4)

# 4. Create a project
PROJ_RES=$(curl -s -X POST "$BASE_URL/organizations/$ORG_ID/projects" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Billing Service","slug":"billing-svc"}')
PROJ_ID=$(echo "$PROJ_RES" | grep -o '"id":"[^"]*' | head -n 1 | cut -d'"' -f4)

# 5. Create an Ingestion API key
KEY_RES=$(curl -s -X POST "$BASE_URL/organizations/$ORG_ID/projects/$PROJ_ID/api-keys" \
  -H "Authorization: Bearer $JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Worker Key"}')
RAW_KEY=$(echo "$KEY_RES" | grep -o '"rawKey":"[^"]*' | cut -d'"' -f4)

echo "Organization ID: $ORG_ID"
echo "Project ID:      $PROJ_ID"
echo "Raw API Key:     $RAW_KEY"

# 6. Ingest logs using the raw API key
curl -s -X POST "$BASE_URL/ingest/logs" \
  -H "x-api-key: $RAW_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "logs": [
      {
        "level": "info",
        "message": "Payment intent created successfully",
        "service": "billing-svc",
        "attributes": { "amount": 4900, "currency": "usd" }
      },
      {
        "level": "error",
        "message": "Gateway gateway timeout on webhook retry",
        "service": "billing-svc",
        "attributes": { "attempt": 3 }
      }
    ]
  }'

# 7. Query logs
curl -s -X GET "$BASE_URL/organizations/$ORG_ID/projects/$PROJ_ID/logs?level=error" \
  -H "Authorization: Bearer $JWT_TOKEN"

# 8. Check analytics overview
curl -s -X GET "$BASE_URL/organizations/$ORG_ID/projects/$PROJ_ID/analytics/overview" \
  -H "Authorization: Bearer $JWT_TOKEN"
```
