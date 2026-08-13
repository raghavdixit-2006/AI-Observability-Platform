# Engineering Guidelines

> This document defines the engineering standards for the AI-Powered Observability Platform.
>
> Every contributor (human or AI assistant) MUST follow these guidelines.
> Consistency is more important than personal preference.
>
> Do not introduce new patterns unless they have been discussed and approved.

---

# General Principles

Always prefer:

- Readability over cleverness
- Simplicity over unnecessary abstraction
- Maintainability over shortcuts
- Composition over inheritance
- Explicit code over implicit behavior
- Small, focused modules
- Predictable architecture

---

# Architecture Rules

The project follows a Modular Monolith architecture with a dedicated AI service.

Frontend
→ Next.js

Backend
→ NestJS

AI
→ Python

Communication

- REST for synchronous APIs
- WebSocket for real-time updates
- Kafka for asynchronous communication

Do NOT introduce additional services without architectural discussion.

---

# Technology Stack

Frontend

- Next.js
- React
- TypeScript

Backend

- NestJS
- TypeScript

AI

- Python
- Scikit-learn

Database

- PostgreSQL

Cache

- Redis

Messaging

- Kafka

Infrastructure

- Docker

Monitoring

- Prometheus
- Grafana

Do not replace technologies without discussion.

---

# Folder Structure

Follow the existing project structure.

Do not create new root folders.

Do not duplicate functionality.

Shared logic belongs inside shared packages.

---

# Naming Conventions

## Files

Use kebab-case.

Example

```
log-parser.service.ts
```

NOT

```
LogParser.ts
```

---

## Classes

Use PascalCase.

```
LogParserService
```

---

## Interfaces

Prefix with I only if already adopted across the module.
Otherwise prefer descriptive names.

```
LogEvent
FeatureVector
```

---

## Variables

camelCase

```
logEvent

featureVector
```

---

## Constants

UPPER_SNAKE_CASE

```
MAX_RETRY_COUNT
```

---

## Environment Variables

UPPER_SNAKE_CASE

```
DATABASE_URL

KAFKA_BROKER
```

---

# Backend Rules

Follow NestJS conventions.

Every feature should have its own module.

Example

```
alerts/

logs/

users/

auth/
```

Each module should contain

- controller
- service
- dto
- entities (when applicable)

Do not place unrelated logic into another module.

---

# zAPI Standards

REST endpoints should use nouns.

Good

```
GET /projects

POST /logs
```

Bad

```
/getProjects

/createLog
```

---

Use proper HTTP methods.

GET

POST

PUT

PATCH

DELETE

---

Return consistent API responses.

Example

```json
{
    "success": true,
    "data": {},
    "message": ""
}
```

---

# Database Rules

Use PostgreSQL.

Never write raw SQL unless necessary.

Prefer ORM/Query Builder.

Always create migrations.

Never modify production schema manually.

---

# Redis Rules

Redis is used only for

- caching
- rate limiting
- temporary state

Never store permanent business data.

---

# Kafka Rules

Kafka is only for asynchronous communication.

Do not use Kafka for request-response communication.

Every event should have a defined schema.

Example

```
CanonicalLogEvent

PredictionGenerated

IncidentCreated
```

Never publish anonymous JSON.

---

# AI Rules

The AI service should ONLY contain

- feature engineering
- training
- inference
- explainability

Do NOT implement

- authentication
- frontend logic
- database business logic

The AI service must remain stateless.

---

# Code Style

Maximum function length

≈50 lines

Maximum class length

≈300 lines

Break large functions into smaller private methods.

Avoid deeply nested code.

Prefer early returns.

---

# Error Handling

Never silently ignore errors.

Never use empty catch blocks.

Log meaningful information.

Return structured errors.

---

# Logging

Use structured logging.

Good

```json
{
    "projectId":"123",
    "service":"auth",
    "level":"ERROR"
}
```

Bad

```
Something went wrong
```

---

# Comments

Comment WHY.

Do not comment WHAT.

Bad

```ts
// increment i

i++;
```

Good

```ts
// Retry because Kafka delivery is at-least-once.

retry();
```

---

# Testing

Every new feature should include

- Unit tests
- Integration tests (where applicable)

Bug fixes should include regression tests.

---

# Security

Never hardcode

- passwords
- API keys
- tokens
- secrets

Always use environment variables.

Validate all external input.

Never trust client-side validation.

---

# Performance

Avoid unnecessary database queries.

Batch writes whenever possible.

Prefer pagination over loading everything.

Avoid blocking operations inside request handlers.

---

# Git Workflow

Use feature branches.

Example

```
feature/log-ingestion

feature/anomaly-detection

fix/kafka-retry
```

Commit messages

```
feat:

fix:

refactor:

docs:

test:

chore:
```

Example

```
feat: implement log normalization pipeline
```

---

# Pull Requests

Before merging

- Build passes
- Tests pass
- Lint passes
- Code reviewed

Never merge broken code.

---

# AI Assistant Rules

AI assistants MUST NOT

- invent architecture
- introduce new libraries without approval
- change folder structure
- rename modules
- change APIs
- modify database schema without discussion
- duplicate existing logic
- ignore project conventions
- hardcode configuration values
- generate placeholder implementations
- leave TODOs as completed work

AI assistants SHOULD

- follow existing architecture
- reuse existing utilities
- write production-quality code
- explain architectural trade-offs
- prefer maintainability
- ask for clarification when requirements are ambiguous

---

# Things Strictly Forbidden

- God classes
- Circular dependencies
- Hardcoded secrets
- Business logic inside controllers
- SQL inside controllers
- Duplicate code
- Copy-paste implementations
- Global mutable state
- Magic numbers
- Unhandled exceptions
- Console debugging committed to Git
- Commented-out dead code
- Unused dependencies

---

# Decision Rule

If a proposed implementation conflicts with this document,

DO NOT implement it.

Raise the architectural concern first.

Architecture decisions always take precedence over implementation speed.