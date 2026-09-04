import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  TELEMETRY_ANALYTICS_REPOSITORY,
  type BucketInterval,
  type TelemetryAnalyticsRepository,
} from '../domain/analytics.repository.port';
import {
  ANOMALY_CONTEXT_REPOSITORY,
  type AnomalyContextRepository,
} from '../domain/anomaly-context.repository.port';
import {
  ANOMALY_REPOSITORY,
  type AnomalyRepository,
} from '../domain/anomaly.repository.port';
import {
  AI_EXPLANATION_PROVIDER,
  type AIExplanationProvider,
} from './ports/ai-explanation.provider.port';
import type { Anomaly } from '../domain/anomaly.types';
import type { AIExplanation } from '../domain/explanation.types';
import { getBucketIntervalAndStep } from './anomaly-utils';

function isHex64(s: string): boolean {
  return /^[a-f0-9]{64}$/i.test(s);
}

@Injectable()
export class AnomalyExplanationService {
  constructor(
    @Inject(TELEMETRY_ANALYTICS_REPOSITORY)
    private readonly analyticsRepo: TelemetryAnalyticsRepository,
    @Inject(ANOMALY_CONTEXT_REPOSITORY)
    private readonly contextRepo: AnomalyContextRepository,
    @Inject(ANOMALY_REPOSITORY)
    private readonly anomalyRepo: AnomalyRepository,
    @Inject(AI_EXPLANATION_PROVIDER)
    private readonly aiProvider: AIExplanationProvider,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(AnomalyExplanationService.name);
  }

  async getExplanation(
    organizationId: string,
    projectId: string,
    anomalyId: string,
  ): Promise<{ anomaly: Anomaly; explanation: AIExplanation }> {
    if (!isHex64(anomalyId)) {
      throw new BadRequestException('Invalid anomalyId format');
    }

    this.logger.info({ anomalyId, projectId }, 'Explanation requested');

    const persisted = await this.anomalyRepo.findByAnomalyId(
      organizationId,
      projectId,
      anomalyId,
    );
    if (!persisted) {
      throw new NotFoundException('Anomaly not found');
    }

    const anomaly: Anomaly = {
      anomalyId: persisted.anomalyId,
      timestamp: persisted.timestamp,
      metric: persisted.metric,
      value: persisted.value,
      baselineMean: persisted.baselineMean,
      baselineStdDev: persisted.baselineStdDev,
      zScore: persisted.zScore,
      direction: persisted.direction,
      severity: persisted.severity,
      reason: persisted.reason,
    };

    const interval = await this.inferInterval(
      organizationId,
      projectId,
      anomaly,
    );
    const { stepMs } = getBucketIntervalAndStep(interval);
    const bucketStart = anomaly.timestamp;
    const bucketEnd = new Date(bucketStart.getTime() + stepMs);

    // Collect context
    const [bucketContext, previousStats, nextStatsRaw, currentStatsRaw] =
      await Promise.all([
        this.contextRepo.getBucketContext(
          organizationId,
          projectId,
          bucketStart,
          bucketEnd,
        ),
        this.fetchSingleBucketStats(
          organizationId,
          projectId,
          new Date(bucketStart.getTime() - stepMs),
          bucketStart,
          interval,
        ),
        this.fetchSingleBucketStats(
          organizationId,
          projectId,
          bucketEnd,
          new Date(bucketEnd.getTime() + stepMs),
          interval,
        ),
        this.fetchSingleBucketStats(
          organizationId,
          projectId,
          bucketStart,
          bucketEnd,
          interval,
        ),
      ]);

    const now = new Date();
    const nextBucketStats =
      bucketEnd.getTime() > now.getTime() ? null : nextStatsRaw;

    const context = {
      anomaly,
      bucket: {
        start: bucketStart,
        end: bucketEnd,
        interval,
        bucketSize:
          interval === '1 hour' ? '1h' : interval === '6 hour' ? '6h' : '1d',
      },
      currentBucketStats: currentStatsRaw ?? {
        bucket: bucketStart,
        total: anomaly.value,
        errorTotal: 0,
      },
      previousBucketStats: previousStats,
      nextBucketStats,
      serviceBreakdown: bucketContext.serviceBreakdown,
      representativeLogs: bucketContext.representativeLogs,
      representativeErrorMessages: bucketContext.representativeErrorMessages,
      traceIds: bucketContext.traceIds,
    };

    let explanation: AIExplanation;
    try {
      explanation = await this.aiProvider.generateAnomalyExplanation(context);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        { err: reason, anomalyId },
        'AI provider failed for explanation',
      );
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'AI provider temporarily unavailable',
      );
    }

    return { anomaly, explanation };
  }

  private async fetchSingleBucketStats(
    organizationId: string,
    projectId: string,
    from: Date,
    to: Date,
    interval: BucketInterval,
  ): Promise<{ bucket: Date; total: number; errorTotal: number } | null> {
    const stats = await this.analyticsRepo.getBucketStats(
      organizationId,
      projectId,
      from,
      to,
      interval,
    );
    if (stats.length === 0) return null;
    const { trunc } = getBucketIntervalAndStep(interval);
    const target = trunc(from).getTime();
    const found = stats.find((s) => s.bucket.getTime() === target);
    return found
      ? {
          bucket: found.bucket,
          total: found.total,
          errorTotal: found.errorTotal,
        }
      : null;
  }

  private async inferInterval(
    organizationId: string,
    projectId: string,
    anomaly: Anomaly,
  ): Promise<BucketInterval> {
    const intervals: BucketInterval[] = ['1 hour', '6 hour', '1 day'];
    for (const interval of intervals) {
      const { stepMs } = getBucketIntervalAndStep(interval);
      const bucketStart = anomaly.timestamp;
      const bucketEnd = new Date(bucketStart.getTime() + stepMs);
      const stats = await this.analyticsRepo.getBucketStats(
        organizationId,
        projectId,
        bucketStart,
        bucketEnd,
        interval,
      );
      const bucket = stats.find(
        (s) => s.bucket.getTime() === bucketStart.getTime(),
      );
      if (!bucket) continue;
      // Compare stored value with bucket's actual total/rate
      if (anomaly.metric === 'log_volume' && bucket.total === anomaly.value) {
        return interval;
      }
      if (anomaly.metric === 'error_rate') {
        const rate = bucket.total === 0 ? 0 : bucket.errorTotal / bucket.total;
        if (Math.abs(rate - anomaly.value) < 1e-9) return interval;
      }
    }
    // Fallback: infer from timestamp alignment
    const ts = anomaly.timestamp;
    if (ts.getUTCMinutes() === 0 && ts.getUTCSeconds() === 0) {
      if (ts.getUTCHours() % 6 === 0 && ts.getUTCHours() === 0) return '1 day';
      if (ts.getUTCHours() % 6 === 0) return '6 hour';
    }
    return '1 hour';
  }
}
