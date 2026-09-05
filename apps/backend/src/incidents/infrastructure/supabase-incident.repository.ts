/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type { CreateIncidentData, Incident } from '../domain/incident.entity';
import type { IncidentListQuery, IncidentRepository } from '../domain/incident.repository.port';

interface IncidentRow {
  id: string;
  organization_id: string;
  project_id: string;
  title: string;
  description: string | null;
  status: string;
  severity: string;
  metric: string;
  direction: string;
  started_at: string;
  last_seen_at: string;
  anomaly_count: number;
  resolved_at: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: IncidentRow): Incident {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    status: row.status as Incident['status'],
    severity: row.severity as Incident['severity'],
    metric: row.metric as Incident['metric'],
    direction: row.direction as Incident['direction'],
    startedAt: new Date(row.started_at),
    lastSeenAt: new Date(row.last_seen_at),
    anomalyCount: row.anomaly_count,
    resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
    acknowledgedAt: row.acknowledged_at ? new Date(row.acknowledged_at) : null,
    acknowledgedBy: row.acknowledged_by,
    resolvedBy: row.resolved_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable()
export class SupabaseIncidentRepository implements IncidentRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseIncidentRepository.name);
  }

  async create(data: CreateIncidentData): Promise<Incident> {
    const { data: row, error } = await this.supabase
      .from('incidents')
      .insert({
        organization_id: data.organizationId,
        project_id: data.projectId,
        title: data.title,
        description: data.description ?? null,
        status: data.status ?? 'OPEN',
        severity: data.severity,
        metric: data.metric,
        direction: data.direction,
        started_at: data.startedAt.toISOString(),
        last_seen_at: data.lastSeenAt.toISOString(),
        anomaly_count: data.anomalyCount ?? 1,
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message, code: (error as { code?: string }).code }, 'create incident failed');
      throw error;
    }
    return mapRow(row as IncidentRow);
  }

  async findById(
    organizationId: string,
    projectId: string,
    incidentId: string,
  ): Promise<Incident | null> {
    const { data, error } = await this.supabase
      .from('incidents')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .eq('id', incidentId)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findById failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data as IncidentRow);
  }

  async findActiveMatchingIncident(
    organizationId: string,
    projectId: string,
    metric: string,
    direction: string,
    timestamp: Date,
  ): Promise<Incident | null> {
    const windowStart = new Date(timestamp.getTime() - 30 * 60 * 1000).toISOString();
    const windowEnd = timestamp.toISOString();
    const { data, error } = await this.supabase
      .from('incidents')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .eq('metric', metric)
      .eq('direction', direction)
      .in('status', ['OPEN', 'ACKNOWLEDGED'])
      .gte('last_seen_at', windowStart)
      .lte('last_seen_at', windowEnd)
      .order('last_seen_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findActiveMatchingIncident failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data as IncidentRow);
  }

  async update(
    organizationId: string,
    projectId: string,
    incidentId: string,
    patch: Partial<CreateIncidentData> & {
      lastSeenAt?: Date;
      anomalyCount?: number;
      severity?: Incident['severity'];
      status?: Incident['status'];
      resolvedAt?: Date | null;
      acknowledgedAt?: Date | null;
      acknowledgedBy?: string | null;
      resolvedBy?: string | null;
    },
  ): Promise<Incident | null> {
    const updateData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.title !== undefined) updateData.title = patch.title;
    if (patch.description !== undefined) updateData.description = patch.description;
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.severity !== undefined) updateData.severity = patch.severity;
    if (patch.lastSeenAt) updateData.last_seen_at = patch.lastSeenAt.toISOString();
    if (patch.anomalyCount !== undefined) updateData.anomaly_count = patch.anomalyCount;
    if (patch.resolvedAt !== undefined) updateData.resolved_at = patch.resolvedAt ? patch.resolvedAt.toISOString() : null;
    if (patch.acknowledgedAt !== undefined) updateData.acknowledged_at = patch.acknowledgedAt ? patch.acknowledgedAt.toISOString() : null;
    if (patch.acknowledgedBy !== undefined) updateData.acknowledged_by = patch.acknowledgedBy;
    if (patch.resolvedBy !== undefined) updateData.resolved_by = patch.resolvedBy;

    const { data, error } = await this.supabase
      .from('incidents')
      .update(updateData)
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .eq('id', incidentId)
      .select('*')
      .single();

    if (error) {
      // No row found returns error with code PGRST116? Use maybeSingle behavior via single will throw if not found
      // For not found, Supabase returns error; we treat as null
      if ((error as { code?: string }).code === 'PGRST116' || error.message.includes('0 rows')) return null;
      this.logger.error({ err: error.message }, 'update incident failed');
      throw error;
    }
    return mapRow(data as IncidentRow);
  }

  async listByProject(
    organizationId: string,
    projectId: string,
    query: IncidentListQuery,
  ): Promise<Incident[]> {
    let builder = this.supabase
      .from('incidents')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId);

    if (query.from) {
      builder = builder.gte('started_at', query.from.toISOString());
    }
    if (query.to) {
      builder = builder.lt('started_at', query.to.toISOString());
    }
    if (query.status) {
      builder = builder.eq('status', query.status.toUpperCase());
    }
    if (query.severity) {
      builder = builder.eq('severity', query.severity.toUpperCase());
    }
    if (query.cursor) {
      const cursorTimestamp = query.cursor.timestamp;
      const cursorId = query.cursor.id;
      builder = builder.or(
        `last_seen_at.lt.${cursorTimestamp},and(last_seen_at.eq.${cursorTimestamp},id.lt.${cursorId})`,
      );
    }

    builder = builder.order('last_seen_at', { ascending: false }).order('id', { ascending: false }).limit(query.limit + 1);

    const { data, error } = await builder;

    if (error) {
      this.logger.error({ err: error.message }, 'listByProject failed');
      throw error;
    }

    const rows = ((data ?? []) as IncidentRow[]).map(mapRow);

    return rows;
  }
}
