export const TELEMETRY_ANALYTICS_REPOSITORY = Symbol(
  'TELEMETRY_ANALYTICS_REPOSITORY',
);

export interface AnalyticsQuery {
  from: Date;
  to: Date;
}

export interface AnalyticsLevels {
  debug: number;
  info: number;
  warn: number;
  error: number;
  fatal: number;
}

export interface AnalyticsServiceBreakdown {
  service: string;
  count: number;
  errorCount: number;
}

export interface AnalyticsTimelineBucket {
  timestamp: Date;
  count: number;
  errorCount: number;
}

export interface AnalyticsOverview {
  from: Date;
  to: Date;
  totalLogs: number;
  levels: AnalyticsLevels;
  errorRate: number;
  services: AnalyticsServiceBreakdown[];
  timeline: AnalyticsTimelineBucket[];
}

export interface BucketStats {
  bucket: Date;
  total: number;
  errorTotal: number;
}

export type BucketInterval = '1 hour' | '6 hour' | '1 day';

export interface TelemetryAnalyticsRepository {
  getOverview(
    organizationId: string,
    projectId: string,
    query: AnalyticsQuery,
  ): Promise<AnalyticsOverview>;

  getBucketStats(
    organizationId: string,
    projectId: string,
    from: Date,
    to: Date,
    bucketInterval: BucketInterval,
  ): Promise<BucketStats[]>;
}
