/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateTelemetryClassificationData,
  TelemetryClassification,
  TelemetryClassificationRepository,
} from '../domain/telemetry-classification.repository.port';

interface ClassificationRow {
  id: string;
  organization_id: string;
  project_id: string;
  event_id: string;
  model_name: string;
  model_version: string;
  classification: string;
  is_error: boolean;
  confidence: number | string;
  latency_ms: number;
  classified_at: string;
  created_at: string;
}

function mapRow(row: ClassificationRow): TelemetryClassification {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    eventId: row.event_id,
    modelName: row.model_name,
    modelVersion: row.model_version,
    classification: row.classification as 'ERROR' | 'NON_ERROR',
    isError: row.is_error,
    confidence: Number(row.confidence),
    latencyMs: row.latency_ms,
    classifiedAt: new Date(row.classified_at),
    createdAt: new Date(row.created_at),
  };
}

@Injectable()
export class SupabaseTelemetryClassificationRepository
  implements TelemetryClassificationRepository
{
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseTelemetryClassificationRepository.name);
  }

  async create(
    data: CreateTelemetryClassificationData,
  ): Promise<TelemetryClassification> {
    const { data: row, error } = await this.supabase
      .from('telemetry_classifications')
      .insert({
        organization_id: data.organizationId,
        project_id: data.projectId,
        event_id: data.eventId,
        model_name: data.modelName,
        model_version: data.modelVersion,
        classification: data.classification,
        is_error: data.isError,
        confidence: data.confidence,
        latency_ms: data.latencyMs,
        classified_at: data.classifiedAt.toISOString(),
      })
      .select('*')
      .maybeSingle();

    if (error) {
      const err = error as { code?: string; message?: string };
      // Idempotency: Duplicate key (23505) means already persisted
      if (err.code === '23505' || err.message?.includes('duplicate')) {
        this.logger.debug(
          {
            eventId: data.eventId,
            projectId: data.projectId,
            modelName: data.modelName,
            modelVersion: data.modelVersion,
          },
          'Duplicate telemetry classification — already persisted',
        );
        const existing = await this.findByProjectAndEventId(
          data.projectId,
          data.eventId,
          data.organizationId,
          data.modelName,
          data.modelVersion,
        );
        if (existing) return existing;
      }

      // Fallback: If table migration has not yet been applied to Supabase
      if (
        err.code === '42P01' ||
        err.code === 'PGRST204' ||
        err.message?.includes('telemetry_classifications')
      ) {
        this.logger.warn(
          { err: err.message, code: err.code },
          'telemetry_classifications table missing or unmigrated; returning transient classification',
        );
        return {
          id: 'transient',
          organizationId: data.organizationId,
          projectId: data.projectId,
          eventId: data.eventId,
          modelName: data.modelName,
          modelVersion: data.modelVersion,
          classification: data.classification,
          isError: data.isError,
          confidence: data.confidence,
          latencyMs: data.latencyMs,
          classifiedAt: data.classifiedAt,
          createdAt: new Date(),
        };
      }

      this.logger.error(
        { err: err.message, code: err.code },
        'create telemetry classification failed',
      );
      throw error;
    }

    if (!row) {
      return {
        id: 'transient',
        organizationId: data.organizationId,
        projectId: data.projectId,
        eventId: data.eventId,
        modelName: data.modelName,
        modelVersion: data.modelVersion,
        classification: data.classification,
        isError: data.isError,
        confidence: data.confidence,
        latencyMs: data.latencyMs,
        classifiedAt: data.classifiedAt,
        createdAt: new Date(),
      };
    }

    return mapRow(row);
  }

  async findByProjectAndEventId(
    projectId: string,
    eventId: string,
    organizationId: string,
    modelName?: string,
    modelVersion?: string,
  ): Promise<TelemetryClassification | null> {
    let query = this.supabase
      .from('telemetry_classifications')
      .select('*')
      .eq('project_id', projectId)
      .eq('event_id', eventId)
      .eq('organization_id', organizationId);

    if (modelName) {
      query = query.eq('model_name', modelName);
    }
    if (modelVersion) {
      query = query.eq('model_version', modelVersion);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
      this.logger.error(
        { err: error.message, projectId, eventId, modelName, modelVersion },
        'findByProjectAndEventId failed',
      );
      return null;
    }

    if (!data) return null;
    return mapRow(data as ClassificationRow);
  }
}

