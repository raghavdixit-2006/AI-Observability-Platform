/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  AnalyticsOverview,
  AnalyticsQuery,
  BucketInterval,
  BucketStats,
  TelemetryAnalyticsRepository,
} from '../domain/analytics.repository.port';

interface RpcRow {
  totalLogs: number;
  levels: Record<string, number>;
  errorRate: number;
  services: Array<{ service: string; count: number; errorCount: number }>;
  timeline: Array<{ timestamp: string; count: number; errorCount: number }>;
}

@Injectable()
export class SupabaseTelemetryAnalyticsRepository implements TelemetryAnalyticsRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseTelemetryAnalyticsRepository.name);
  }

  async getOverview(
    organizationId: string,
    projectId: string,
    query: AnalyticsQuery,
  ): Promise<AnalyticsOverview> {
    const { data, error } = await this.supabase.rpc(
      'get_telemetry_analytics_overview',
      {
        p_organization_id: organizationId,
        p_project_id: projectId,
        p_from: query.from.toISOString(),
        p_to: query.to.toISOString(),
      },
    );

    if (error) {
      this.logger.error(
        { err: error.message, organizationId, projectId },
        'getOverview RPC failed',
      );
      throw error;
    }

    const row = data as RpcRow;

    // Defensive defaults — function already guarantees shape but be explicit
    const levels = {
      debug: Number(row.levels?.debug ?? 0),
      info: Number(row.levels?.info ?? 0),
      warn: Number(row.levels?.warn ?? 0),
      error: Number(row.levels?.error ?? 0),
      fatal: Number(row.levels?.fatal ?? 0),
    };

    const services =
      (row.services ?? []).map((s) => ({
        service: String(s.service),
        count: Number(s.count),
        errorCount: Number(s.errorCount),
      })) ?? [];

    const timeline =
      (row.timeline ?? []).map((b) => ({
        timestamp: new Date(b.timestamp),
        count: Number(b.count),
        errorCount: Number(b.errorCount),
      })) ?? [];

    return {
      from: new Date(query.from),
      to: new Date(query.to),
      totalLogs: Number(row.totalLogs ?? 0),
      levels,
      errorRate: Number(row.errorRate ?? 0),
      services,
      timeline,
    };
  }

  async getBucketStats(
    organizationId: string,
    projectId: string,
    from: Date,
    to: Date,
    bucketInterval: BucketInterval,
  ): Promise<BucketStats[]> {
    const { data, error } = await this.supabase.rpc(
      'get_telemetry_bucket_stats',
      {
        p_organization_id: organizationId,
        p_project_id: projectId,
        p_from: from.toISOString(),
        p_to: to.toISOString(),
        p_bucket: bucketInterval,
      },
    );

    if (error) {
      this.logger.error(
        { err: error.message, organizationId, projectId, bucketInterval },
        'getBucketStats RPC failed',
      );
      throw error;
    }

    const rows = (data ?? []) as Array<{
      bucket: string;
      total: number;
      error_total: number;
    }>;

    return rows.map((r) => ({
      bucket: new Date(r.bucket),
      total: Number(r.total),
      errorTotal: Number(r.error_total),
    }));
  }
}
