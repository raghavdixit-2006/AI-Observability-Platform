import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  AnomalyBucketContext,
  AnomalyContextRepository,
} from '../domain/anomaly-context.repository.port';

@Injectable()
export class SupabaseAnomalyContextRepository implements AnomalyContextRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseAnomalyContextRepository.name);
  }

  async getBucketContext(
    organizationId: string,
    projectId: string,
    bucketStart: Date,
    bucketEnd: Date,
  ): Promise<AnomalyBucketContext> {
    // Fetch up to 100 representative logs: prioritize error/fatal first
    // Two queries to ensure error logs are represented
    const errorLogsPromise = this.supabase
      .from('telemetry_events')
      .select('timestamp,level,message,service,trace_id,span_id')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .gte('timestamp', bucketStart.toISOString())
      .lt('timestamp', bucketEnd.toISOString())
      .in('level', ['error', 'fatal'])
      .order('timestamp', { ascending: false })
      .limit(50);

    const recentLogsPromise = this.supabase
      .from('telemetry_events')
      .select('timestamp,level,message,service,trace_id,span_id')
      .eq('organization_id', organizationId)
      .eq('project_id', projectId)
      .gte('timestamp', bucketStart.toISOString())
      .lt('timestamp', bucketEnd.toISOString())
      .order('timestamp', { ascending: false })
      .limit(100);

    const [
      { data: errorLogs, error: err1 },
      { data: recentLogs, error: err2 },
    ] = await Promise.all([errorLogsPromise, recentLogsPromise]);

    if (err1) {
      this.logger.error(
        { err: err1.message },
        'getBucketContext errorLogs failed',
      );
      throw err1;
    }
    if (err2) {
      this.logger.error(
        { err: err2.message },
        'getBucketContext recentLogs failed',
      );
      throw err2;
    }

    const errorRows = (errorLogs ?? []) as Array<{
      timestamp: string;
      level: string;
      message: string;
      service: string;
      trace_id: string | null;
      span_id: string | null;
    }>;
    const recentRows = (recentLogs ?? []) as Array<{
      timestamp: string;
      level: string;
      message: string;
      service: string;
      trace_id: string | null;
      span_id: string | null;
    }>;

    // Merge with error prioritization, deduplicate by timestamp+message+service (simple)
    const seen = new Set<string>();
    const merged: typeof recentRows = [];
    for (const r of errorRows) {
      const key = `${r.timestamp}|${r.message}|${r.service}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    }
    for (const r of recentRows) {
      if (merged.length >= 100) break;
      const key = `${r.timestamp}|${r.message}|${r.service}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    }
    const sliced = merged.slice(0, 100);

    const representativeLogs = sliced.map((r) => ({
      timestamp: new Date(r.timestamp),
      level: r.level,
      message: String(r.message).slice(0, 1000),
      service: String(r.service),
      traceId: r.trace_id,
      spanId: r.span_id,
    }));

    // Service breakdown derived from sampled logs (bounded)
    const svcMap = new Map<string, { count: number; errorCount: number }>();
    for (const r of sliced) {
      const cur = svcMap.get(r.service) ?? { count: 0, errorCount: 0 };
      cur.count += 1;
      if (r.level === 'error' || r.level === 'fatal') cur.errorCount += 1;
      svcMap.set(r.service, cur);
    }
    const serviceBreakdown = Array.from(svcMap.entries())
      .map(([service, v]) => ({
        service,
        count: v.count,
        errorCount: v.errorCount,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);

    // Representative error messages distinct
    const errorMessages = Array.from(
      new Set(
        sliced
          .filter((r) => r.level === 'error' || r.level === 'fatal')
          .map((r) => String(r.message).slice(0, 1000)),
      ),
    ).slice(0, 20);

    const traceIds = Array.from(
      new Set(sliced.map((r) => r.trace_id).filter((t): t is string => !!t)),
    ).slice(0, 20);

    return {
      serviceBreakdown,
      representativeLogs,
      representativeErrorMessages: errorMessages,
      traceIds,
    };
  }
}
