/**
 * Persisted normalized telemetry event — separate from transport NormalizedTelemetryEvent.
 * No apiKeyId, no rawKey, no secrets.
 */
export interface TelemetryEvent {
  id: string;
  organizationId: string;
  projectId: string;
  eventId: string;
  ingestionId: string;
  timestamp: Date;
  ingestedAt: Date;
  level: string;
  message: string;
  service: string;
  traceId: string | null;
  spanId: string | null;
  attributes: Record<string, unknown>;
  createdAt: Date;
}

export interface CreateTelemetryEventData {
  organizationId: string;
  projectId: string;
  eventId: string;
  ingestionId: string;
  timestamp: Date;
  ingestedAt: Date;
  level: string;
  message: string;
  service: string;
  traceId?: string | null;
  spanId?: string | null;
  attributes: Record<string, unknown>;
}
