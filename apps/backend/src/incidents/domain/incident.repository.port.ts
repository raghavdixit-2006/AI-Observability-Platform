import type { CreateIncidentData, Incident } from './incident.entity';

export const INCIDENT_REPOSITORY = Symbol('INCIDENT_REPOSITORY');

export interface IncidentListQuery {
  from?: Date;
  to?: Date;
  status?: string;
  severity?: string;
  cursor?: { timestamp: string; id: string };
  limit: number;
}

export interface IncidentRepository {
  create(data: CreateIncidentData): Promise<Incident>;
  findById(
    organizationId: string,
    projectId: string,
    incidentId: string,
  ): Promise<Incident | null>;
  findActiveMatchingIncident(
    organizationId: string,
    projectId: string,
    metric: string,
    direction: string,
    timestamp: Date,
  ): Promise<Incident | null>;
  update(
    organizationId: string,
    projectId: string,
    incidentId: string,
    patch: Partial<CreateIncidentData> & { lastSeenAt?: Date; anomalyCount?: number; severity?: Incident['severity']; status?: Incident['status']; resolvedAt?: Date | null; acknowledgedAt?: Date | null; acknowledgedBy?: string | null; resolvedBy?: string | null },
  ): Promise<Incident | null>;
  listByProject(
    organizationId: string,
    projectId: string,
    query: IncidentListQuery,
  ): Promise<Incident[]>;
}
