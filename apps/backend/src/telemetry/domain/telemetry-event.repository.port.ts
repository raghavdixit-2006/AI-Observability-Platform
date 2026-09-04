import type {
  CreateTelemetryEventData,
  TelemetryEvent,
} from './telemetry-event.entity';

export const TELEMETRY_EVENT_REPOSITORY = Symbol('TELEMETRY_EVENT_REPOSITORY');

export interface TelemetryQuery {
  from: Date;
  to: Date;
  level?: string;
  service?: string;
  traceId?: string;
  spanId?: string;
  search?: string;
  cursor?: { timestamp: string; id: string };
  limit: number;
}

export interface TelemetryEventRepository {
  create(data: CreateTelemetryEventData): Promise<TelemetryEvent>;
  findByProjectAndEventId(
    projectId: string,
    eventId: string,
    organizationId: string,
  ): Promise<TelemetryEvent | null>;
  findMany(
    organizationId: string,
    projectId: string,
    query: TelemetryQuery,
  ): Promise<TelemetryEvent[]>;
}
