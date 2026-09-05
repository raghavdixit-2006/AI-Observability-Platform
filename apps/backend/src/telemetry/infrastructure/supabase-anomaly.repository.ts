/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateAnomalyData,
  PersistedAnomaly,
} from '../domain/anomaly.entity';
import type {
  AnomalyListQuery,
  AnomalyRepository,
} from '../domain/anomaly.repository.port';

interface AnomalyRow {
  id: string;
  organization_id: string;
  project_id: string;
  anomaly_id: string;
  timestamp: string;
  metric: string;
  value: number;
  baseline_mean: number;
  baseline_stddev: number;
  z_score: number;
  direction: string;
  severity: string;
  reason: string;
  created_at: string;
}

function mapRow(row: AnomalyRow): PersistedAnomaly {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    anomalyId: row.anomaly_id,
    timestamp: new Date(row.timestamp),
    metric: row.metric as PersistedAnomaly['metric'],
    value: Number(row.value),
    baselineMean: Number(row.baseline_mean),
    baselineStdDev: Number(row.baseline_stddev),
    zScore: Number(row.z_score),
    direction: row.direction as PersistedAnomaly['direction'],
    severity: row.severity as PersistedAnomaly['severity'],
    reason: row.reason,
    createdAt: new Date(row.created_at),
  };
}

@Injectable()
export class SupabaseAnomalyRepository implements AnomalyRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseAnomalyRepository.name);
  }

  async create(data: CreateAnomalyData): Promise<PersistedAnomaly> {
    const { data: row, error } = await this.supabase
      .from('anomalies')
      .insert({
        organization_id: data.organizationId,
        project_id: data.projectId,
        anomaly_id: data.anomalyId,
        timestamp: data.timestamp.toISOString(),
        metric: data.metric,
        value: data.value,
        baseline_mean: data.baselineMean,
        baseline_stddev: data.baselineStdDev,
        z_score: data.zScore,
        direction: data.direction,
        severity: data.severity,
        reason: data.reason,
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error(
        { err: error.message, code: (error as { code?: string }).code },
        'create anomaly failed',
      );
      throw error;
    }

    return mapRow(row as AnomalyRow);
  }

  async findByAnomalyId(
    organizationId: string,
    projectId: string,
    anomalyId: string,
  ): Promise<PersistedAnomaly | null> {
    const { data, error } = await this.supabase
      .from('anomalies')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .eq('anomaly_id', anomalyId)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findByAnomalyId failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data as AnomalyRow);
  }

  async listByProject(
    organizationId: string,
    projectId: string,
    query: AnomalyListQuery,
  ): Promise<PersistedAnomaly[]> {
    let builder = this.supabase
      .from('anomalies')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .gte('timestamp', query.from.toISOString())
      .lt('timestamp', query.to.toISOString());

    if (query.metric) {
      builder = builder.eq('metric', query.metric);
    }
    if (query.severity) {
      builder = builder.eq('severity', query.severity);
    }
    if (query.direction) {
      builder = builder.eq('direction', query.direction);
    }
    if (query.cursor) {
      const cursorTimestamp = query.cursor.timestamp;
      const cursorId = query.cursor.id;
      builder = builder.or(
        `timestamp.lt.${cursorTimestamp},and(timestamp.eq.${cursorTimestamp},id.lt.${cursorId})`,
      );
    }

    builder = builder
      .order('timestamp', { ascending: false })
      .order('id', { ascending: false })
      .limit(query.limit + 1);

    const { data, error } = await builder;

    if (error) {
      this.logger.error({ err: error.message }, 'listByProject failed');
      throw error;
    }

    return ((data ?? []) as AnomalyRow[]).map(mapRow);
  }
}
