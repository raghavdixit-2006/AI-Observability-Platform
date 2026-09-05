import type { TelemetryEvent } from '../../domain/telemetry-event.entity';

export class TelemetryEventDto {
  id!: string;
  eventId!: string;
  ingestionId!: string;
  timestamp!: string;
  ingestedAt!: string;
  level!: string;
  message!: string;
  service!: string;
  traceId!: string | null;
  spanId!: string | null;
  attributes!: Record<string, unknown>;

  static fromEntity(entity: TelemetryEvent): TelemetryEventDto {
    const dto = new TelemetryEventDto();
    dto.id = entity.id;
    dto.eventId = entity.eventId;
    dto.ingestionId = entity.ingestionId;
    dto.timestamp = entity.timestamp.toISOString();
    dto.ingestedAt = entity.ingestedAt.toISOString();
    dto.level = entity.level;
    dto.message = entity.message;
    dto.service = entity.service;
    dto.traceId = entity.traceId;
    dto.spanId = entity.spanId;
    dto.attributes = entity.attributes;
    return dto;
  }
}

export class QueryLogsResponseDto {
  data!: TelemetryEventDto[];
  nextCursor!: string | null;
}
