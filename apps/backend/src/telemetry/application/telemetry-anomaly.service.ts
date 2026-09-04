import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  TELEMETRY_ANALYTICS_REPOSITORY,
  type TelemetryAnalyticsRepository,
} from '../domain/analytics.repository.port';
import type { Anomaly } from '../domain/anomaly.types';
import {
  calculateMean,
  calculateStdDev,
  calculateZScore,
  generateAnomalyId,
  generateReason,
  getDirection,
  getSeverity,
  selectBucketInterval,
} from './anomaly-utils';

const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000;
const BASELINE_DAYS = 7;
const MIN_BASELINE_SAMPLES = 6;
const MIN_VOLUME = 10;

export interface RawAnomalyQuery {
  from?: string;
  to?: string;
}

export interface AnomalyOverview {
  from: string;
  to: string;
  bucketSize: string;
  anomalies: Anomaly[];
}

@Injectable()
export class TelemetryAnomalyService {
  constructor(
    @Inject(TELEMETRY_ANALYTICS_REPOSITORY)
    private readonly repo: TelemetryAnalyticsRepository,
  ) {}

  async getAnomalies(
    organizationId: string,
    projectId: string,
    raw: RawAnomalyQuery,
  ): Promise<AnomalyOverview> {
    const { from, to } = raw;
    const now = new Date();
    let fromDate: Date;
    let toDate: Date;

    if (from && to) {
      fromDate = new Date(from);
      toDate = new Date(to);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        throw new BadRequestException('Invalid from/to timestamp');
      }
    } else if (from && !to) {
      fromDate = new Date(from);
      toDate = now;
      if (Number.isNaN(fromDate.getTime())) {
        throw new BadRequestException('Invalid from timestamp');
      }
    } else if (!from && to) {
      toDate = new Date(to);
      if (Number.isNaN(toDate.getTime())) {
        throw new BadRequestException('Invalid to timestamp');
      }
      fromDate = new Date(toDate.getTime() - DEFAULT_WINDOW_MS);
    } else {
      toDate = now;
      fromDate = new Date(now.getTime() - DEFAULT_WINDOW_MS);
    }

    if (fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException('from must be before to');
    }
    if (toDate.getTime() - fromDate.getTime() > MAX_WINDOW_MS) {
      throw new BadRequestException('Time range must not exceed 30 days');
    }

    const windowMs = toDate.getTime() - fromDate.getTime();
    const { interval, bucketSize } = selectBucketInterval(windowMs);

    const baselineFrom = new Date(
      fromDate.getTime() - BASELINE_DAYS * 24 * 60 * 60 * 1000,
    );
    const baselineTo = new Date(fromDate);

    // Fetch bucket stats for requested and baseline windows (same interval)
    const [requestedBuckets, baselineBuckets] = await Promise.all([
      this.repo.getBucketStats(
        organizationId,
        projectId,
        fromDate,
        toDate,
        interval,
      ),
      this.repo.getBucketStats(
        organizationId,
        projectId,
        baselineFrom,
        baselineTo,
        interval,
      ),
    ]);

    // Baseline insufficient check — count generated buckets (including zeros)
    if (baselineBuckets.length < MIN_BASELINE_SAMPLES) {
      return {
        from: fromDate.toISOString(),
        to: toDate.toISOString(),
        bucketSize,
        anomalies: [],
      };
    }

    // Prepare baseline distributions
    const baselineVolumes = baselineBuckets.map((b) => b.total);
    const baselineVolumeMean = calculateMean(baselineVolumes);
    const baselineVolumeStdDev = calculateStdDev(
      baselineVolumes,
      baselineVolumeMean,
    );

    const baselineErrorRates = baselineBuckets.map((b) =>
      b.total === 0 ? 0 : b.errorTotal / b.total,
    );
    const baselineErrorMean = calculateMean(baselineErrorRates);
    const baselineErrorStdDev = calculateStdDev(
      baselineErrorRates,
      baselineErrorMean,
    );

    const anomalies: Anomaly[] = [];

    for (const bucket of requestedBuckets) {
      const timestampIso = bucket.bucket.toISOString();

      // --- log_volume ---
      if (bucket.total >= MIN_VOLUME) {
        const z = calculateZScore(
          bucket.total,
          baselineVolumeMean,
          baselineVolumeStdDev,
        );
        const absZ = Math.abs(z);
        const severity = getSeverity(absZ);
        if (severity) {
          const direction = getDirection(z);
          anomalies.push({
            anomalyId: generateAnomalyId(
              projectId,
              timestampIso,
              'log_volume',
              direction,
            ),
            timestamp: bucket.bucket,
            metric: 'log_volume',
            value: bucket.total,
            baselineMean: baselineVolumeMean,
            baselineStdDev: baselineVolumeStdDev,
            zScore: z,
            direction,
            severity,
            reason: generateReason('log_volume', z, direction),
          });
        }
      }

      // --- error_rate ---
      if (bucket.total >= MIN_VOLUME) {
        const rate = bucket.total === 0 ? 0 : bucket.errorTotal / bucket.total;
        const z = calculateZScore(rate, baselineErrorMean, baselineErrorStdDev);
        const absZ = Math.abs(z);
        const severity = getSeverity(absZ);
        if (severity) {
          const direction = getDirection(z);
          anomalies.push({
            anomalyId: generateAnomalyId(
              projectId,
              timestampIso,
              'error_rate',
              direction,
            ),
            timestamp: bucket.bucket,
            metric: 'error_rate',
            value: rate,
            baselineMean: baselineErrorMean,
            baselineStdDev: baselineErrorStdDev,
            zScore: z,
            direction,
            severity,
            reason: generateReason('error_rate', z, direction),
          });
        }
      }
    }

    // Sort anomalies by timestamp asc for deterministic output
    anomalies.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      bucketSize,
      anomalies,
    };
  }
}
