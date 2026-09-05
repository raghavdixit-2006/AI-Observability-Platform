/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await, @typescript-eslint/no-unsafe-return */
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AnomalyExplanationService } from './anomaly-explanation.service';
import { generateAnomalyId } from './anomaly-utils';

describe('AnomalyExplanationService', () => {
  let analyticsRepo: { getBucketStats: jest.Mock };
  let contextRepo: { getBucketContext: jest.Mock };
  let anomalyRepo: { findByAnomalyId: jest.Mock };
  let aiProvider: { generateAnomalyExplanation: jest.Mock };
  let service: AnomalyExplanationService;
  let logger: any;

  const projectId = '11111111-1111-4111-8111-111111111111';
  const organizationId = '22222222-2222-4222-8222-222222222222';

  function truncateHour(d: Date): Date {
    const nd = new Date(d);
    nd.setUTCMinutes(0, 0, 0);
    return nd;
  }
  function floor6h(d: Date): Date {
    return new Date(
      Math.floor(d.getTime() / (6 * 60 * 60 * 1000)) * (6 * 60 * 60 * 1000),
    );
  }
  function truncateDay(d: Date): Date {
    const nd = new Date(d);
    nd.setUTCHours(0, 0, 0, 0);
    return nd;
  }

  function makeBucketStats(
    from: Date,
    to: Date,
    interval: string,
    targetBucket?: Date,
    targetTotal?: number,
  ): any[] {
    let stepMs: number;
    let trunc: (d: Date) => Date;
    if (interval === '1 hour') {
      stepMs = 60 * 60 * 1000;
      trunc = truncateHour;
    } else if (interval === '6 hour') {
      stepMs = 6 * 60 * 60 * 1000;
      trunc = floor6h;
    } else {
      stepMs = 24 * 60 * 60 * 1000;
      trunc = truncateDay;
    }
    const truncFrom = trunc(from);
    const truncTo = trunc(new Date(to.getTime() - 1));
    const buckets: any[] = [];
    for (let t = truncFrom.getTime(); t <= truncTo.getTime(); t += stepMs) {
      const bucket = new Date(t);
      let total = 10;
      const errorTotal = 0;
      // For error rate tests, we need errorTotal 5 baseline, but we handle per test override
      if (
        targetBucket &&
        bucket.getTime() === targetBucket.getTime() &&
        targetTotal !== undefined
      ) {
        total = targetTotal;
      }
      buckets.push({ bucket, total, errorTotal });
    }
    return buckets;
  }

  beforeEach(() => {
    analyticsRepo = { getBucketStats: jest.fn() };
    contextRepo = {
      getBucketContext: jest.fn().mockResolvedValue({
        serviceBreakdown: [{ service: 'api', count: 10, errorCount: 1 }],
        representativeLogs: [
          {
            timestamp: new Date(),
            level: 'error',
            message: 'boom',
            service: 'api',
            traceId: 'trace-1',
            spanId: null,
          },
        ],
        representativeErrorMessages: ['boom'],
        traceIds: ['trace-1'],
      }),
    };
    anomalyRepo = {
      findByAnomalyId: jest.fn(
        async (orgId: string, projId: string, anomalyId: string) => {
          if (anomalyId === 'a'.repeat(64)) return null;
          // Brute-force to find matching bucket/metric/direction
          const intervals = ['1 hour', '6 hour', '1 day'] as const;
          const now = new Date();
          const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          for (const interval of intervals) {
            let stepMs: number;
            let trunc: (d: Date) => Date;
            if (interval === '1 hour') {
              stepMs = 60 * 60 * 1000;
              trunc = truncateHour;
            } else if (interval === '6 hour') {
              stepMs = 6 * 60 * 60 * 1000;
              trunc = floor6h;
            } else {
              stepMs = 24 * 60 * 60 * 1000;
              trunc = truncateDay;
            }
            const truncStart = trunc(start);
            const truncEnd = trunc(now);
            const buckets: Date[] = [];
            for (
              let t = truncStart.getTime();
              t <= truncEnd.getTime();
              t += stepMs
            )
              buckets.push(new Date(t));
            for (const bucket of buckets) {
              const iso = bucket.toISOString();
              for (const metric of ['log_volume', 'error_rate'] as const) {
                for (const direction of ['spike', 'drop'] as const) {
                  const hash = generateAnomalyId(
                    projId,
                    iso,
                    metric,
                    direction,
                  );
                  if (hash === anomalyId) {
                    return {
                      id: 'test-id',
                      organizationId: orgId,
                      projectId: projId,
                      anomalyId,
                      timestamp: bucket,
                      metric,
                      value: metric === 'log_volume' ? 100 : 0.5,
                      baselineMean: metric === 'log_volume' ? 10 : 0.05,
                      baselineStdDev: 0,
                      zScore: 10,
                      direction,
                      severity: 'critical' as const,
                      reason:
                        metric === 'log_volume'
                          ? 'Log volume was 10.00 standard deviations above the 7-day baseline.'
                          : 'Error rate was 10.00 standard deviations above the 7-day baseline.',
                      createdAt: new Date(),
                    };
                  }
                }
              }
            }
          }
          return null;
        },
      ),
    };
    aiProvider = {
      generateAnomalyExplanation: jest.fn().mockResolvedValue({
        summary: 'test summary',
        observed: ['obs'],
        likelyCauses: ['cause'],
        affectedServices: ['api'],
        evidence: ['ev'],
        recommendedChecks: ['check'],
        confidence: 'high',
      }),
    };
    logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
    };
    service = new AnomalyExplanationService(
      analyticsRepo as any,
      contextRepo,
      anomalyRepo as any,
      aiProvider,
      logger,
    );

    // Default: for any getBucketStats, return 10 per bucket
    analyticsRepo.getBucketStats.mockImplementation(
      async (_org: any, _proj: any, from: Date, to: Date, interval: string) => {
        return makeBucketStats(from, to, interval);
      },
    );
  });

  it('rejects invalid anomalyId format', async () => {
    await expect(
      service.getExplanation(organizationId, projectId, 'not-hex'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getExplanation(organizationId, projectId, 'short'),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns 404 for nonexistent anomaly', async () => {
    const fakeId = 'a'.repeat(64);
    await expect(
      service.getExplanation(organizationId, projectId, fakeId),
    ).rejects.toThrow(NotFoundException);
  });

  it('reconstructs valid anomaly and calls provider with bounded context', async () => {
    const targetBucket = truncateHour(
      new Date(Date.now() - 2 * 60 * 60 * 1000),
    );
    const anomalyId = generateAnomalyId(
      projectId,
      targetBucket.toISOString(),
      'log_volume',
      'spike',
    );
    anomalyRepo.findByAnomalyId.mockResolvedValue({
      id: 'test-id',
      organizationId,
      projectId,
      anomalyId,
      timestamp: targetBucket,
      metric: 'log_volume',
      value: 100,
      baselineMean: 10,
      baselineStdDev: 0,
      zScore: 10,
      direction: 'spike',
      severity: 'critical',
      reason:
        'Log volume was 10.00 standard deviations above the 7-day baseline.',
      createdAt: new Date(),
    } as any);

    const result = await service.getExplanation(
      organizationId,
      projectId,
      anomalyId,
    );
    expect(result.anomaly.anomalyId).toBe(anomalyId);
    expect(result.anomaly.metric).toBe('log_volume');
    expect(result.explanation.summary).toBeDefined();
    expect(aiProvider.generateAnomalyExplanation).toHaveBeenCalledWith(
      expect.objectContaining({
        anomaly: expect.objectContaining({ anomalyId }),
        bucket: expect.objectContaining({ start: targetBucket }),
      }),
    );
    const ctx = aiProvider.generateAnomalyExplanation.mock.calls[0][0];
    expect(ctx.representativeLogs.length).toBeLessThanOrEqual(100);
    expect(ctx.representativeErrorMessages.length).toBeLessThanOrEqual(20);
    expect(ctx.traceIds.length).toBeLessThanOrEqual(20);
    const serialized = JSON.stringify(ctx);
    expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(
      50 * 1024,
    );
  });

  it('provider malformed response throws 503', async () => {
    const targetBucket = truncateHour(
      new Date(Date.now() - 3 * 60 * 60 * 1000),
    );
    const anomalyId = generateAnomalyId(
      projectId,
      targetBucket.toISOString(),
      'log_volume',
      'spike',
    );
    analyticsRepo.getBucketStats.mockImplementation(
      async (_org: any, _proj: any, from: Date, to: Date, interval: string) => {
        return makeBucketStats(from, to, interval, targetBucket, 100);
      },
    );
    aiProvider.generateAnomalyExplanation.mockRejectedValue(
      new ServiceUnavailableException('Invalid AI provider response'),
    );
    await expect(
      service.getExplanation(organizationId, projectId, anomalyId),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('provider timeout throws 503', async () => {
    const targetBucket = truncateHour(
      new Date(Date.now() - 4 * 60 * 60 * 1000),
    );
    const anomalyId = generateAnomalyId(
      projectId,
      targetBucket.toISOString(),
      'log_volume',
      'spike',
    );
    analyticsRepo.getBucketStats.mockImplementation(
      async (_org: any, _proj: any, from: Date, to: Date, interval: string) => {
        return makeBucketStats(from, to, interval, targetBucket, 100);
      },
    );
    aiProvider.generateAnomalyExplanation.mockRejectedValue(
      new ServiceUnavailableException('AI provider timed out'),
    );
    await expect(
      service.getExplanation(organizationId, projectId, anomalyId),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('deterministic anomaly facts remain authoritative', async () => {
    const targetBucket = truncateHour(
      new Date(Date.now() - 5 * 60 * 60 * 1000),
    );
    const anomalyId = generateAnomalyId(
      projectId,
      targetBucket.toISOString(),
      'log_volume',
      'spike',
    );
    analyticsRepo.getBucketStats.mockImplementation(
      async (_org: any, _proj: any, from: Date, to: Date, interval: string) => {
        return makeBucketStats(from, to, interval, targetBucket, 100);
      },
    );
    const result = await service.getExplanation(
      organizationId,
      projectId,
      anomalyId,
    );
    expect(result.anomaly.severity).toBeDefined();
    expect(['medium', 'high', 'critical']).toContain(result.anomaly.severity);
    expect((result.explanation as any).severity).toBeUndefined();
    expect((result.explanation as any).zScore).toBeUndefined();
  });

  it('anomalyId generation is deterministic', () => {
    const id1 = generateAnomalyId(
      projectId,
      '2025-02-08T00:00:00.000Z',
      'log_volume',
      'spike',
    );
    const id2 = generateAnomalyId(
      projectId,
      '2025-02-08T00:00:00.000Z',
      'log_volume',
      'spike',
    );
    expect(id1).toBe(id2);
  });
});
