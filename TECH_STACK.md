# Technology Stack

> This document defines the official technology stack for the AI-Powered Observability Platform.
>
> Contributors (human or AI) must use the technologies listed below unless an architectural decision explicitly approves a change.

---

# Core Principles

- Prefer proven, production-ready technologies.
- Avoid introducing additional frameworks without discussion.
- Choose maintainability over trendiness.
- Keep the technology stack consistent across the project.

---

# Frontend

## Framework

- Next.js

**Purpose**

- Dashboard
- Authentication
- Project management
- Incident visualization
- Configuration pages

---

## Language

- TypeScript

---

## UI

- React
- Tailwind CSS

---

## Charts

- Recharts

**Purpose**

- Metrics
- Incident timelines
- System health
- AI analytics

---

# Backend

## Framework

- NestJS

**Purpose**

- REST APIs
- Authentication
- WebSocket Gateway
- Log ingestion
- Alert management
- Kafka integration
- Business logic

---

## Language

- TypeScript

---

## API Documentation

- Swagger (OpenAPI)

---

## Validation

- class-validator
- class-transformer

---

# AI & Machine Learning

## Language

- Python

---

## Machine Learning

Current

- Scikit-learn

Future

- XGBoost
- PyTorch (if required)

---

## Data Processing

- Pandas
- NumPy

---

## Explainability

Future

- SHAP

---

# Database

## Primary Database

- PostgreSQL

Purpose

- Users
- Projects
- Alerts
- Incidents
- Metadata
- Configuration

---

## ORM

- Prisma

---

# Cache

- Redis

Purpose

- Caching
- Rate limiting
- Temporary state
- Session storage
- Frequently accessed metadata

Redis must NOT be used as the primary database.

---

# Event Streaming

- Apache Kafka

Purpose

- Log ingestion
- AI pipeline
- Internal event communication

Kafka must only be used for asynchronous communication.

---

# Containerization

- Docker

Purpose

- Local development
- Consistent runtime
- Production containers

---

## Local Orchestration

- Docker Compose

---

## Future

- Kubernetes

Only after the platform requires horizontal scaling.

---

# Monitoring

## Metrics

- Prometheus

---

## Dashboards

- Grafana

---

## Observability

- OpenTelemetry (planned)

Purpose

- Logs
- Metrics
- Traces

---

# Authentication

- JWT
- Refresh Tokens
- API Keys
- Role-Based Access Control (RBAC)

---

# Communication

## REST

Purpose

- Client APIs

---

## WebSocket

Purpose

- Live dashboard updates
- Real-time alerts

---

## Kafka

Purpose

- Internal asynchronous processing

---

# Development Tools

## Version Control

- Git
- GitHub

---

## Package Manager

Frontend / Backend

- npm

Python

- pip

---

## Code Quality

- ESLint
- Prettier

---

## Testing

Backend

- Jest

Frontend

- React Testing Library

AI

- Pytest

---

# Infrastructure

Development

- Docker Compose

Production (Future)

- Kubernetes

---

# Logging

Backend

- Pino (via NestJS)

Purpose

- Structured logging
- JSON log output
- Production logging

---

# Environment Management

Configuration must be managed using

- .env files
- NestJS Config Module

Secrets must never be committed to Git.

---

# Project Structure

Repository Strategy

- Monorepo

Applications

- Frontend
- Backend
- AI Service
- SDK (Future)

Shared Packages

- Shared Types
- API Contracts
- Shared Utilities

---

# Approved Libraries

Frontend

- Next.js
- React
- Tailwind CSS
- Recharts

Backend

- NestJS
- Prisma
- KafkaJS
- Redis
- Swagger

AI

- Scikit-learn
- Pandas
- NumPy

Infrastructure

- Docker
- Docker Compose
- Kafka
- PostgreSQL
- Redis
- Prometheus
- Grafana

---

# Technologies Not Currently Approved

Do NOT introduce the following without architectural discussion.

Backend

- Express.js
- Fastify (direct usage)
- Spring Boot
- Django

Database

- MongoDB
- MySQL
- Firebase

Cache

- Memcached

Messaging

- RabbitMQ
- ActiveMQ

Frontend

- Angular
- Vue
- Svelte

State Management

- Redux
- MobX

AI

- TensorFlow
- LangChain
- LlamaIndex

Deployment

- Serverless Functions

---

# Future Roadmap

Potential future additions

- OpenTelemetry
- Kubernetes
- Helm
- ArgoCD
- MLflow
- MinIO
- Jaeger
- Tempo
- Loki
- XGBoost
- PyTorch

These technologies are under evaluation and are NOT part of the current implementation unless explicitly adopted.

---

# Technology Decision Policy

No new dependency, framework, library, or infrastructure component may be added without documenting:

1. Why it is needed.
2. Alternatives considered.
3. Performance impact.
4. Security impact.
5. Maintenance cost.
6. Architectural impact.

Technology consistency is more important than adopting the newest tools.