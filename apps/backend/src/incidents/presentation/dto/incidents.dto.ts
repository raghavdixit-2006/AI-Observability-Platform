import type { Incident } from '../../domain/incident.entity';

export class IncidentDto {
  id!: string;
  title!: string;
  description!: string | null;
  status!: string;
  severity!: string;
  metric!: string;
  direction!: string;
  startedAt!: string;
  lastSeenAt!: string;
  anomalyCount!: number;
  resolvedAt!: string | null;
  acknowledgedAt!: string | null;
  createdAt!: string;
  updatedAt!: string;

  static fromEntity(entity: Incident): IncidentDto {
    const dto = new IncidentDto();
    dto.id = entity.id;
    dto.title = entity.title;
    dto.description = entity.description;
    dto.status = entity.status;
    dto.severity = entity.severity;
    dto.metric = entity.metric;
    dto.direction = entity.direction;
    dto.startedAt = entity.startedAt.toISOString();
    dto.lastSeenAt = entity.lastSeenAt.toISOString();
    dto.anomalyCount = entity.anomalyCount;
    dto.resolvedAt = entity.resolvedAt ? entity.resolvedAt.toISOString() : null;
    dto.acknowledgedAt = entity.acknowledgedAt ? entity.acknowledgedAt.toISOString() : null;
    dto.createdAt = entity.createdAt.toISOString();
    dto.updatedAt = entity.updatedAt.toISOString();
    return dto;
  }
}

export class ListIncidentsResponseDto {
  items!: IncidentDto[];
  nextCursor!: string | null;
}
