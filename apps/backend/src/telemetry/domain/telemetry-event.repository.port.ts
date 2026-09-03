import type {
  CreateTelemetryEventData,
  TelemetryEvent,
} from './telemetry-event.entity';

export const TELEMETRY_EVENT_REPOSITORY = Symbol('TELEMETRY_EVENT_REPOSITORY');

export interface TelemetryEventRepository {
  create(data: CreateTelemetryEventData): Promise<TelemetryEvent>;
  findByProjectAndEventId(
    projectId: string,
    eventId: string,
    organizationId: string,
  ): Promise<TelemetryEvent | null>;
}
