export const ANOMALY_CONTEXT_REPOSITORY = Symbol('ANOMALY_CONTEXT_REPOSITORY');

export interface AnomalyBucketContext {
  serviceBreakdown: Array<{
    service: string;
    count: number;
    errorCount: number;
  }>;
  representativeLogs: Array<{
    timestamp: Date;
    level: string;
    message: string;
    service: string;
    traceId: string | null;
    spanId: string | null;
  }>;
  representativeErrorMessages: string[];
  traceIds: string[];
}

export interface AnomalyContextRepository {
  getBucketContext(
    organizationId: string,
    projectId: string,
    bucketStart: Date,
    bucketEnd: Date,
  ): Promise<AnomalyBucketContext>;
}
