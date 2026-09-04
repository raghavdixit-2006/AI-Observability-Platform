import type { CreateAnomalyData, PersistedAnomaly } from './anomaly.entity';

export const ANOMALY_REPOSITORY = Symbol('ANOMALY_REPOSITORY');

export interface AnomalyListQuery {
  from: Date;
  to: Date;
  metric?: string;
  severity?: string;
  direction?: string;
  cursor?: { timestamp: string; id: string };
  limit: number;
}

export interface AnomalyRepository {
  create(data: CreateAnomalyData): Promise<PersistedAnomaly>;
  findByAnomalyId(
    organizationId: string,
    projectId: string,
    anomalyId: string,
  ): Promise<PersistedAnomaly | null>;
  listByProject(
    organizationId: string,
    projectId: string,
    query: AnomalyListQuery,
  ): Promise<PersistedAnomaly[]>;
}
