import { createHash } from 'crypto';
import type { BucketInterval } from '../domain/analytics.repository.port';
import type {
  AnomalyDirection,
  AnomalyMetric,
  AnomalySeverity,
} from '../domain/anomaly.types';

export function selectBucketInterval(windowMs: number): {
  interval: BucketInterval;
  bucketSize: string;
} {
  const DAY = 24 * 60 * 60 * 1000;
  if (windowMs <= DAY) return { interval: '1 hour', bucketSize: '1h' };
  if (windowMs <= 7 * DAY) return { interval: '6 hour', bucketSize: '6h' };
  return { interval: '1 day', bucketSize: '1d' };
}

function truncateHour(d: Date): Date {
  const nd = new Date(d);
  nd.setUTCMinutes(0, 0, 0);
  return nd;
}
function truncateDay(d: Date): Date {
  const nd = new Date(d);
  nd.setUTCHours(0, 0, 0, 0);
  return nd;
}
function floor6h(d: Date): Date {
  return new Date(
    Math.floor(d.getTime() / (6 * 60 * 60 * 1000)) * (6 * 60 * 60 * 1000),
  );
}

export function getBucketIntervalAndStep(bucketInterval: BucketInterval): {
  stepMs: number;
  trunc: (d: Date) => Date;
} {
  if (bucketInterval === '1 hour')
    return { stepMs: 60 * 60 * 1000, trunc: truncateHour };
  if (bucketInterval === '6 hour')
    return { stepMs: 6 * 60 * 60 * 1000, trunc: floor6h };
  return { stepMs: 24 * 60 * 60 * 1000, trunc: truncateDay };
}

export function calculateMean(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((a, b) => a + b, 0);
  return sum / values.length;
}

export function calculateStdDev(values: number[], mean: number): number {
  if (values.length === 0) return 0;
  // population stddev
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

export function calculateZScore(
  current: number,
  mean: number,
  stdDev: number,
): number {
  if (stdDev === 0) {
    if (current === mean) return 0;
    // Treat as large deviation; cap to 10 for severity critical
    return current > mean ? 10 : -10;
  }
  return (current - mean) / stdDev;
}

export function getSeverity(absZ: number): AnomalySeverity | null {
  if (absZ >= 5) return 'critical';
  if (absZ >= 4) return 'high';
  if (absZ >= 3) return 'medium';
  return null;
}

export function generateAnomalyId(
  projectId: string,
  timestamp: string,
  metric: AnomalyMetric,
  direction: AnomalyDirection,
): string {
  const payload = `${projectId}:${timestamp}:${metric}:${direction}`;
  return createHash('sha256').update(payload).digest('hex');
}

export function generateReason(
  metric: AnomalyMetric,
  zScore: number,
  direction: AnomalyDirection,
): string {
  const abs = Math.abs(zScore).toFixed(2);
  const base = direction === 'spike' ? 'above' : 'below';
  if (metric === 'log_volume') {
    return `Log volume was ${abs} standard deviations ${base} the 7-day baseline.`;
  }
  return `Error rate was ${abs} standard deviations ${base} the 7-day baseline.`;
}

export function getDirection(zScore: number): AnomalyDirection {
  return zScore >= 0 ? 'spike' : 'drop';
}
