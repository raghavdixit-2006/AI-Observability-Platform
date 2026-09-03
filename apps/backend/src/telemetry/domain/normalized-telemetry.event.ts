/**
 * Canonical NormalizedTelemetryEvent — v1
 * See docs/PHASE3.5B-DESIGN.md §4
 */
export interface NormalizedTelemetryEvent {
  eventId: string;
  ingestionId: string;
  organizationId: string;
  projectId: string;
  timestamp: string; // ISO8601 normalized
  ingestedAt: string; // ISO8601 preserved
  normalizedAt: string; // ISO8601 when normalizer ran
  source: {
    service: string;
    ip?: string;
    collector: string;
  };
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  message: string;
  traceId?: string;
  spanId?: string;
  attributes?: Record<string, unknown>;
  v: 1;
}

export const TELEMETRY_NORMALIZED_TOPIC = 'telemetry.normalized';
