# Architecture Decision Records

> This file records architectural decisions for the AI-Powered Observability
> Platform. Statuses: PROPOSED / ACCEPTED / SUPERSEDED.
>
> Decisions listed here bind all contributors (human or AI). Do not silently
> contradict a recorded decision; propose a new ADR instead.

---

# ADR-0001: Kafka delivery semantics — UNRESOLVED BY DESIGN

**Status:** OPEN — to be finalized when the telemetry event contracts are
designed (the telemetry ingestion/processing milestone; phase numbering per
PROJECT.md / CONTEXT.md).

## Decision

Kafka delivery semantics, producer idempotence, consumer acknowledgment,
retry, dead-letter handling, ordering, partitioning strategy,
deduplication, and event identity will be finalized when the telemetry
event contracts are designed.

Until then:

- The producer runs **non-idempotent** with an explicitly pinned
  `DefaultPartitioner` (`src/infrastructure/kafka/kafka.providers.ts`).
- Consumer handler failures are **logged and skipped** by the generic
  consumer runner. This is infrastructure scaffolding only.

## Consequences

- Do NOT enable producer idempotence "just because production Kafka should
  have it". Idempotence interacts with retry limits; enabling it while
  retries stay bounded would silently weaken exactly-once claims without
  delivering real guarantees.
- Delivery guarantees need to be decided alongside: event identity,
  producer semantics, consumer semantics, acknowledgment, retry, DLQ,
  alerting/metrics on failures, ordering, and deduplication.
- The current log-and-continue handler behavior must NOT survive into the
  real telemetry pipeline by inertia. When consumers become product code,
  the processing-failure policy (retry → DLQ → alert/metric) is an explicit,
  tested decision.
