Yep. Give Antigravity/Gemini this as the **initial backend architecture prompt**. It explicitly tells it **not to start implementing business logic yet**.

```md
# Backend Architecture & Initial Structure Prompt

You are acting as a Senior Backend Engineer and Software Architect.

We are building a production-grade **AI-Powered Observability Platform**.

The backend uses:

- NestJS
- TypeScript
- PostgreSQL
- Redis
- Kafka
- Python AI/ML services
- Docker
- Prometheus

The backend must be designed for maintainability, scalability, and eventual production deployment.

---

# IMPORTANT RULE

DO NOT immediately implement business logic.

First create the backend structure and architectural skeleton.

Do NOT invent additional product features.

Do NOT create unnecessary microservices.

Do NOT create placeholder implementations pretending to be functional.

The current objective is:

1. Establish the NestJS backend architecture.
2. Create module boundaries.
3. Establish dependency boundaries.
4. Create configuration infrastructure.
5. Establish database and infrastructure integration points.
6. Create health-check infrastructure.
7. Prepare the project for Kafka and AI services.
8. Keep the system runnable after the structural changes.

---

# ARCHITECTURAL DECISION

The platform backend will initially use a:

## Modular Monolith + Event-Driven Architecture

NestJS will initially run as one deployable backend application.

Kafka will be used for asynchronous/high-throughput telemetry processing.

Python AI/ML will remain an independent service.

DO NOT split every NestJS module into an independent microservice.

We will extract modules into services later only when scalability or operational requirements justify it.

---

# HIGH-LEVEL ARCHITECTURE

The system should follow this architecture:

Client / Collector
        |
        v
   NestJS API
        |
        +----------------------+
        |                      |
        v                      v
   PostgreSQL                Redis
        |
        |
        v
      Kafka
        |
        +-----------------------+
        |                       |
        v                       v
 Telemetry Processing      AI/ML Service
                                |
                                v
                         Anomaly Detection
                                |
                                v
                          Root Cause Analysis
                                |
                                v
                         Incident Engine
                                |
                                v
                           Alert Engine
                                |
                 +--------------+--------------+
                 |              |              |
               Email          Slack        WebSocket
```

---

# ARCHITECTURAL PLANES

Keep these responsibilities conceptually separate.

## 1. Control Plane

Responsible for:

* Authentication
* Users
* Organizations
* Projects
* API keys
* Collector configuration
* Alert configuration

## 2. Data Plane

Responsible for:

* Log ingestion
* Telemetry validation
* Normalization
* Kafka publishing
* Telemetry processing

## 3. Intelligence Plane

Responsible for:

* Feature processing
* AI inference
* Anomaly detection
* Root cause analysis
* Model metadata

## 4. Incident / Presentation Plane

Responsible for:

* Incident lifecycle
* Alerting
* Notification dispatch
* Dashboard data
* Real-time updates

These boundaries should be reflected in module responsibilities.

---

# INITIAL NESTJS STRUCTURE

Create the following structure:

src/

├── main.ts
├── app.module.ts
│
├── config/
│
├── common/
│   ├── decorators/
│   ├── guards/
│   ├── filters/
│   ├── interceptors/
│   ├── pipes/
│   ├── exceptions/
│   └── utils/
│
├── health/
│
├── auth/
│
├── organizations/
│
├── projects/
│
├── api-keys/
│
├── collectors/
│
├── ingestion/
│
├── telemetry/
│
├── incidents/
│
├── alerts/
│
├── notifications/
│
├── dashboards/
│
└── ai/

Do not add modules simply because they might be useful someday.

---

# MODULE RESPONSIBILITIES

## config

Centralized application configuration.

Responsibilities:

* environment variables
* environment validation
* database configuration
* Redis configuration
* Kafka configuration
* authentication configuration
* application configuration

Configuration must not be scattered throughout modules.

---

# common

Contains genuinely cross-cutting infrastructure.

Examples:

* authentication decorators
* guards
* exception filters
* request logging
* validation pipes
* interceptors
* shared utility functions

Do not turn `common` into a dumping ground.

A utility belongs here only if it is genuinely shared.

---

# health

Responsible only for application/infrastructure health checks.

Eventually check:

* NestJS application
* PostgreSQL
* Redis
* Kafka

Do not put business logic here.

---

# auth

Responsible for:

* user authentication
* JWT access tokens
* refresh tokens
* password handling
* authentication guards

Do not mix organization/project authorization logic into authentication itself.

---

# organizations

Responsible for:

* organizations
* organization membership
* organization-level access

---

# projects

Responsible for:

* observability projects
* project configuration
* project ownership
* project-level authorization

Every telemetry event should ultimately belong to a project.

---

# api-keys

Responsible for machine-to-machine authentication.

Collectors should authenticate using API keys rather than user JWTs.

Example:

Collector
|
| API Key
v
POST /api/v1/ingest/logs

The API key must resolve to the appropriate project.

Never store raw API keys in plaintext.

---

# collectors

Responsible for:

* collector registration
* collector metadata
* collector status
* collector configuration

The backend should not care whether telemetry comes from:

* Docker
* Vercel
* Kubernetes
* HTTP
* another future source

Collectors must ultimately produce a common telemetry contract.

---

# ingestion

This is one of the most important modules.

Responsibilities:

1. Authenticate incoming telemetry.
2. Validate incoming payload.
3. Resolve project identity.
4. Add ingestion metadata.
5. Publish telemetry to Kafka.
6. Return an acknowledgement.

Example endpoint:

POST /api/v1/ingest/logs

The ingestion request must NOT:

* perform AI inference
* perform root cause analysis
* execute expensive database operations
* send notifications
* perform complex processing

The desired flow is:

Collector
|
v
Ingestion API
|
v
Kafka
|
v
202 Accepted

The heavy processing happens asynchronously.

---

# telemetry

Responsible for telemetry domain concepts and processing contracts.

Initially define the architectural boundary for:

* telemetry events
* normalized telemetry
* telemetry metadata
* service identity
* event types

The telemetry module should not contain AI logic.

---

# incidents

Responsible for the incident lifecycle.

AI should NOT directly create user-facing incidents.

Instead:

AI inference result
|
v
Incident Engine
|
+--> existing incident?
|
+--> deduplication
|
+--> severity
|
+--> affected services
|
v
Incident

The incident module owns:

* incident creation
* incident state
* incident updates
* incident resolution
* incident timeline
* incident correlation

Possible lifecycle:

DETECTED
↓
INVESTIGATING
↓
IDENTIFIED
↓
RECOVERING
↓
RESOLVED

The exact states can be finalized later.

---

# alerts

Responsible for:

* alert policies
* alert rules
* alert deduplication
* deciding whether an incident should trigger an alert

Do NOT implement notification-provider logic here.

---

# notifications

Responsible for:

* Email
* Slack
* Discord
* future notification channels

The alert engine decides WHEN to notify.

The notification module decides HOW to deliver the notification.

---

# dashboards

Responsible for read-oriented data required by the frontend.

Examples:

* incident summaries
* service health
* anomaly summaries
* recent alerts
* system statistics

Do not duplicate domain logic here.

---

# ai

The NestJS backend must NOT implement Python ML algorithms.

The AI module represents the integration boundary with the external Python AI service.

Responsibilities:

* AI inference contracts
* AI service communication
* inference request/response handling
* model metadata
* AI result validation

Architecture:

NestJS
|
| internal API / Kafka
v
Python AI Service

The Python service owns:

* Scikit-learn
* model loading
* anomaly detection
* root cause models
* feature processing specific to ML
* model inference

---

# KAFKA ARCHITECTURE

Kafka is used for asynchronous telemetry processing.

Initial conceptual topics:

telemetry.raw
telemetry.normalized
telemetry.features
ai.inference
incidents.events

Do not implement all consumers yet.

First establish the Kafka integration boundary.

The desired pipeline is:

telemetry.raw
|
v
Normalizer
|
v
telemetry.normalized
|
v
Feature Processor
|
v
telemetry.features
|
v
AI Service
|
v
incidents.events

---

# DATABASE ARCHITECTURE

PostgreSQL is the system of record for operational/domain data.

Eventually it will contain entities such as:

* users
* organizations
* organization_members
* projects
* api_keys
* collectors
* services
* incidents
* incident_events
* alerts
* alert_rules
* notification_channels
* model_versions

Do NOT implement the complete schema yet.

Only establish the database integration architecture.

Every project-owned entity must support multi-tenancy through organization/project relationships.

---

# REDIS

Redis is NOT the primary database.

Use Redis for things such as:

* rate limiting
* short-lived caching
* deduplication
* temporary processing state
* distributed locks where required

Do not use Redis as permanent storage.

---

# MULTI-TENANCY

Design the backend around:

Organization
|
+---- Project A
|
+---- Project B

Telemetry belongs to a project.

Incidents belong to a project.

Alerts belong to a project.

API keys belong to a project.

Authorization must prevent cross-project data access.

Do not postpone this until later.

---

# API VERSIONING

All public APIs should use:

/api/v1/...

Do not create unversioned production APIs.

---

# SECURITY BASELINE

Prepare infrastructure for:

* JWT authentication
* refresh tokens
* API key authentication
* RBAC
* request validation
* rate limiting
* secure headers
* CORS configuration
* centralized exception handling
* structured logging
* secret management through environment configuration

Do not hardcode secrets.

---

# REQUEST VALIDATION

Use NestJS validation infrastructure.

Incoming DTOs must be validated.

Do not trust:

* request bodies
* query parameters
* headers
* API keys
* project IDs

---

# LOGGING

Use structured logging.

Logs should contain useful fields such as:

timestamp
level
service
requestId
traceId
message
metadata

Never log:

* passwords
* raw JWTs
* API keys
* secrets
* sensitive user information

---

# INITIAL MODULE IMPLEMENTATION ORDER

Do NOT implement everything simultaneously.

Implement in this order.

## Phase 1 — Foundation

Build:

1. NestJS application
2. configuration
3. global validation
4. global exception handling
5. structured logging
6. health checks
7. Docker support

The application must run successfully.

---

## Phase 2 — Database & Infrastructure

Implement:

1. PostgreSQL connection
2. Redis connection
3. Kafka connection
4. configuration validation
5. infrastructure health checks

The application must be able to verify:

PostgreSQL ✓
Redis ✓
Kafka ✓

---

## Phase 3 — Identity & Multi-tenancy

Implement:

1. Auth
2. Users
3. Organizations
4. Organization membership
5. Projects
6. API keys

At the end of this phase:

A user should be able to authenticate and create/access a project.

---

## Phase 4 — Telemetry Ingestion

Implement:

1. Collector registration
2. API-key authentication
3. Telemetry DTO/schema
4. Ingestion endpoint
5. Kafka producer
6. telemetry.raw topic

Test:

Collector
↓
POST /api/v1/ingest/logs
↓
Kafka
↓
telemetry.raw

Do NOT build AI yet.

---

## Phase 5 — Processing Pipeline

Implement:

1. Kafka consumer
2. telemetry normalization
3. event validation
4. metadata enrichment
5. telemetry.normalized topic

Then implement feature-window processing.

---

## Phase 6 — AI Integration

Only after the telemetry pipeline is stable.

Implement:

NestJS
↓
AI contract
↓
Python AI service
↓
anomaly result
↓
RCA result

Do not couple NestJS to Scikit-learn internals.

---

## Phase 7 — Incident Engine

Consume AI results.

Implement:

* incident creation
* correlation
* deduplication
* severity
* lifecycle
* incident timeline

---

## Phase 8 — Alerting

Implement:

Incident
↓
Alert policy
↓
Notification service

Then add:

* email
* Slack
* Discord

---

## Phase 9 — Real-time Dashboard

Implement:

* WebSocket gateway
* incident events
* live service status
* dashboard queries

---

# CLEAN ARCHITECTURE RULES

Within each important domain module, maintain separation between:

```text
domain/
application/
infrastructure/
presentation/
```

Use this where complexity justifies it.

Do NOT blindly create four layers for every trivial module.

For example:

```text
incidents/
├── domain/
├── application/
├── infrastructure/
└── presentation/
```

The domain must not depend on:

* NestJS
* PostgreSQL
* Redis
* Kafka
* HTTP

Infrastructure depends on domain/application abstractions.

---

# DEPENDENCY RULE

Follow:

Presentation
↓
Application
↓
Domain

Infrastructure implements interfaces required by the application/domain.

Avoid:

Controller
↓
Repository
↓
random module
↓
another controller

No circular dependencies.

---

# WHAT NOT TO BUILD YET

Do NOT implement:

* ML algorithms
* LLM integration
* codebase analysis
* Slack integration
* Discord integration
* complex dashboards
* advanced analytics
* Kubernetes deployment
* microservice extraction
* distributed tracing infrastructure
* complicated event sourcing

These come later.

---

# FIRST MILESTONE

The first milestone should produce:

```text
NestJS Backend
       │
       ├── Configuration ✓
       ├── Logging ✓
       ├── Validation ✓
       ├── Error handling ✓
       ├── Health checks ✓
       ├── PostgreSQL ✓
       ├── Redis ✓
       └── Kafka ✓
```

No business functionality is required yet.

The backend must:

1. Start successfully.
2. Load configuration safely.
3. Connect to infrastructure.
4. Expose a health endpoint.
5. Shut down gracefully.
6. Produce clean structured logs.
7. Be Docker-compatible.

---

# IMPORTANT DEVELOPMENT RULE

After completing each milestone:

1. Run the application.
2. Run tests.
3. Verify infrastructure connectivity.
4. Verify graceful shutdown.
5. Review the architecture.
6. Only then proceed to the next milestone.

Do not create the entire backend in one giant implementation.

Build it incrementally.

Before writing significant code, inspect the existing repository and preserve existing project conventions.

If an existing structure conflicts with this architecture, explain the conflict before changing it.

Do not silently rewrite existing functionality.

The goal is a production-grade modular NestJS backend that can eventually scale into independently deployable services without requiring a complete rewrite.

```
```
