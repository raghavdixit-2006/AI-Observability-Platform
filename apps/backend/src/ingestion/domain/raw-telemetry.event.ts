/**
 * Kafka topic: telemetry.raw — v1
 * One message per log entry. Server-generated identity, never trusts client org/project.
 * This contract must survive Phase 4 (normalizer) → Phase 5 (AI).
 */
export interface RawTelemetryEvent {
  eventId: string; // uuid v4, per log entry
  ingestionId: string; // uuid v4, per HTTP request (batch)
  organizationId: string; // from ApiKeyGuard
  projectId: string; // from ApiKeyGuard
  apiKeyId: string; // from ApiKeyGuard
  timestamp: string; // ISO8601 — client timestamp if provided & valid, else ingestedAt
  ingestedAt: string; // ISO8601 — server ingestion time
  receivedAt: string; // alias of ingestedAt for OTel compat
  source: {
    ip?: string;
    service: string; // DTO.service or "unknown"
    collector: string; // "api" for now
  };
  payload: {
    level: string;
    message: string;
    traceId?: string;
    spanId?: string;
    attributes?: Record<string, unknown>;
  };
  v: 1;
}

export const TELEMETRY_RAW_TOPIC = 'telemetry.raw';
