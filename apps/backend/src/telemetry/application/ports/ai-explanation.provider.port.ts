import type { Anomaly } from '../../domain/anomaly.types';
import type { BucketStats } from '../../domain/analytics.repository.port';
import type { AIExplanation } from '../../domain/explanation.types';

export const AI_EXPLANATION_PROVIDER = Symbol('AI_EXPLANATION_PROVIDER');

export interface AIExplanationContext {
  anomaly: Anomaly;
  bucket: {
    start: Date;
    end: Date;
    interval: string;
    bucketSize: string;
  };
  currentBucketStats: BucketStats;
  previousBucketStats: BucketStats | null;
  nextBucketStats: BucketStats | null;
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

export interface AIExplanationProvider {
  generateAnomalyExplanation(
    context: AIExplanationContext,
  ): Promise<AIExplanation>;
}
