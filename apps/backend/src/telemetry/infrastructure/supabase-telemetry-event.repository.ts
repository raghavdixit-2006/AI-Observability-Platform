/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateTelemetryEventData,
  TelemetryEvent,
} from '../domain/telemetry-event.entity';
import type {
  TelemetryEventRepository,
  TelemetryQuery,
} from '../domain/telemetry-event.repository.port';

interface TelemetryRow {
  id: string;
  organization_id: string;
  project_id: string;
  event_id: string;
  ingestion_id: string;
  timestamp: string;
  ingested_at: string;
  level: string;
  message: string;
  service: string;
  trace_id: string | null;
  span_id: string | null;
  attributes: Record<string, unknown> | null;
  created_at: string;
}

function mapRow(row: TelemetryRow): TelemetryEvent {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    eventId: row.event_id,
    ingestionId: row.ingestion_id,
    timestamp: new Date(row.timestamp),
    ingestedAt: new Date(row.ingested_at),
    level: row.level,
    message: row.message,
    service: row.service,
    traceId: row.trace_id,
    spanId: row.span_id,
    attributes: (row.attributes as Record<string, unknown>) ?? {},
    createdAt: new Date(row.created_at),
  };
}

@Injectable()
export class SupabaseTelemetryEventRepository implements TelemetryEventRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseTelemetryEventRepository.name);
  }

  async create(data: CreateTelemetryEventData): Promise<TelemetryEvent> {
    const { data: row, error } = await this.supabase
      .from('telemetry_events')
      .insert({
        organization_id: data.organizationId,
        project_id: data.projectId,
        event_id: data.eventId,
        ingestion_id: data.ingestionId,
        timestamp: data.timestamp.toISOString(),
        ingested_at: data.ingestedAt.toISOString(),
        level: data.level,
        message: data.message,
        service: data.service,
        trace_id: data.traceId ?? null,
        span_id: data.spanId ?? null,
        attributes: data.attributes ?? {},
      })
      .select('*')
      .single();

    if (error) {
      // Let service handle 23505 as idempotent
      this.logger.error(
        { err: error.message, code: (error as { code?: string }).code },
        'create telemetry event failed',
      );
      throw error;
    }

    return mapRow(row);
  }

  async findByProjectAndEventId(
    projectId: string,
    eventId: string,
    organizationId: string,
  ): Promise<TelemetryEvent | null> {
    const { data, error } = await this.supabase
      .from('telemetry_events')
      .select('*')
      .eq('project_id', projectId)
      .eq('event_id', eventId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) {
      this.logger.error(
        { err: error.message },
        'findByProjectAndEventId failed',
      );
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findMany(
    organizationId: string,
    projectId: string,
    query: TelemetryQuery,
  ): Promise<TelemetryEvent[]> {
    let builder = this.supabase
      .from('telemetry_events')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .gte('timestamp', query.from.toISOString())
      .lt('timestamp', query.to.toISOString());

    if (query.level) {
      builder = builder.eq('level', query.level);
    }
    if (query.service) {
      builder = builder.ilike('service', query.service);
    }
    if (query.traceId) {
      builder = builder.eq('trace_id', query.traceId);
    }
    if (query.spanId) {
      builder = builder.eq('span_id', query.spanId);
    }
    if (query.search) {
      // Simple ILIKE on message or service
      const escaped = query.search.replace(/%/g, '\\%').replace(/_/g, '\\_');
      builder = builder.or(
        `message.ilike.%${escaped}%,service.ilike.%${escaped}%`,
      );
    }
    if (query.cursor) {
      const cursorTimestamp = query.cursor.timestamp;
      const cursorId = query.cursor.id;
      // For timestamp DESC, id DESC: next page is timestamp < cursor OR (timestamp = cursor AND id < cursorId)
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
      this.logger.error({ err: error.message }, 'findMany failed');
      throw error;
    }

    return ((data ?? []) as TelemetryRow[]).map(mapRow);
  }
}
