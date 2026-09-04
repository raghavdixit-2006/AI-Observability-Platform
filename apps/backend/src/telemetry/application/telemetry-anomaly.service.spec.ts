/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/require-await, @typescript-eslint/no-unused-vars, @typescript-eslint/no-unsafe-return */
import { BadRequestException } from '@nestjs/common';
import { TelemetryAnomalyService } from './telemetry-anomaly.service';
import * as utils from './anomaly-utils';

describe('TelemetryAnomalyService', () => {
  let repo: { getBucketStats: jest.Mock };
  let service: TelemetryAnomalyService;

  beforeEach(() => {
    repo = { getBucketStats: jest.fn() };
    service = new TelemetryAnomalyService(repo as never);
    // Default: baseline 7 days hourly has 10 buckets of 10 logs each, requested 1 bucket
    // Will be overridden per test
  });

  function mockBaselineVolumes(count: number, volume: number) {
    // Returns baselineBuckets with `count` buckets each with total=volume
    const buckets = Array.from({ length: count }, (_, i) => ({
      bucket: new Date(Date.now() - (count - i) * 60 * 60 * 1000),
      total: volume,
      errorTotal: 0,
    }));
    return buckets;
  }

  it('defaults to 24h window', async () => {
    repo.getBucketStats.mockResolvedValue([]);
    await service.getAnomalies('org-1', 'proj-1', {});
    expect(repo.getBucketStats).toHaveBeenCalledTimes(2);
    const firstCall = repo.getBucketStats.mock.calls[0];
    const from = firstCall[2] as Date;
    const to = firstCall[3] as Date;
    expect(to.getTime() - from.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(firstCall[4]).toBe('1 hour'); // bucket interval for 24h
  });

  it('uses explicit from/to', async () => {
    repo.getBucketStats.mockResolvedValue([]);
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-02T00:00:00.000Z';
    await service.getAnomalies('org-1', 'proj-1', { from, to });
    const call = repo.getBucketStats.mock.calls[0];
    expect(call[2]).toEqual(new Date(from));
    expect(call[3]).toEqual(new Date(to));
  });

  it('selects hourly for <=24h, 6h for <=7d, daily for >7d', async () => {
    repo.getBucketStats.mockResolvedValue([]);
    // 10 hours -> hourly
    await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-01T00:00:00.000Z',
      to: '2025-01-01T10:00:00.000Z',
    });
    expect(repo.getBucketStats.mock.calls[0][4]).toBe('1 hour');
    repo.getBucketStats.mockClear();
    repo.getBucketStats.mockResolvedValue([]);
    // 3 days -> 6 hour
    await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-01T00:00:00.000Z',
      to: '2025-01-04T00:00:00.000Z',
    });
    expect(repo.getBucketStats.mock.calls[0][4]).toBe('6 hour');
    repo.getBucketStats.mockClear();
    repo.getBucketStats.mockResolvedValue([]);
    // 10 days -> 1 day
    await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-01T00:00:00.000Z',
      to: '2025-01-11T00:00:00.000Z',
    });
    expect(repo.getBucketStats.mock.calls[0][4]).toBe('1 day');
  });

  it('baseline window is 7 days before from', async () => {
    repo.getBucketStats.mockResolvedValue([]);
    const from = '2025-01-10T00:00:00.000Z';
    const to = '2025-01-11T00:00:00.000Z';
    await service.getAnomalies('org-1', 'proj-1', { from, to });
    const baselineCall = repo.getBucketStats.mock.calls[1];
    expect(baselineCall[2]).toEqual(new Date('2025-01-03T00:00:00.000Z'));
    expect(baselineCall[3]).toEqual(new Date(from));
    expect(baselineCall[4]).toBe('1 hour');
  });

  it('rejects >30d window', async () => {
    repo.getBucketStats.mockResolvedValue([]);
    await expect(
      service.getAnomalies('org-1', 'proj-1', {
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects from == to', async () => {
    await expect(
      service.getAnomalies('org-1', 'proj-1', {
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects from > to', async () => {
    await expect(
      service.getAnomalies('org-1', 'proj-1', {
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('minimum baseline samples <6 results in no anomalies', async () => {
    // Baseline returns only 5 buckets
    const baseline = mockBaselineVolumes(5, 10);
    const requested = [
      {
        bucket: new Date('2025-01-10T00:00:00.000Z'),
        total: 100,
        errorTotal: 0,
      },
    ];
    repo.getBucketStats.mockImplementation(async (_org, _proj, from, _to) => {
      // First call is requested, second is baseline
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(res.anomalies).toEqual([]);
  });

  it('minimum traffic threshold <10 not classified', async () => {
    const baseline = mockBaselineVolumes(10, 50);
    const requested = [
      { bucket: new Date('2025-01-10T00:00:00.000Z'), total: 9, errorTotal: 0 },
    ];
    repo.getBucketStats.mockImplementation(async (_org, _proj, from) => {
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(res.anomalies).toEqual([]);
  });

  it('volume spike detected', async () => {
    // Baseline mean 20, stddev 2, current 100 => z 40 => critical
    const baseline = Array.from({ length: 10 }, () => ({
      bucket: new Date(),
      total: 20,
      errorTotal: 0,
    }));
    // Make stddev small but not zero: 10 buckets 19,20,21 etc. Use uniform 20 => stddev 0 case handled: we want stddev >0
    // Let's use varied baseline: 18,19,20,21,22 etc average 20 stddev ~1.4
    const varied = [18, 19, 20, 21, 22, 18, 19, 20, 21, 22].map((v) => ({
      bucket: new Date(),
      total: v,
      errorTotal: 0,
    }));
    const requested = [
      {
        bucket: new Date('2025-01-10T00:00:00.000Z'),
        total: 100,
        errorTotal: 0,
      },
    ];
    repo.getBucketStats.mockImplementation(async (_o, _p, from) => {
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return varied as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(
      res.anomalies.some(
        (a) => a.metric === 'log_volume' && a.direction === 'spike',
      ),
    ).toBe(true);
    const spike = res.anomalies.find((a) => a.metric === 'log_volume')!;
    expect(spike.severity).toBe('critical');
    expect(spike.zScore).toBeGreaterThan(5);
  });

  it('volume drop detected', async () => {
    const baseline = Array.from({ length: 10 }, () => ({
      bucket: new Date(),
      total: 100,
      errorTotal: 0,
    }));
    const requested = [
      {
        bucket: new Date('2025-01-10T00:00:00.000Z'),
        total: 10,
        errorTotal: 0,
      },
    ];
    // Make baseline stddev small: all 100 => stddev 0 => current 10 => z -10 => critical drop
    repo.getBucketStats.mockImplementation(async (_o, _p, from) => {
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(
      res.anomalies.some(
        (a) => a.metric === 'log_volume' && a.direction === 'drop',
      ),
    ).toBe(true);
  });

  it('error rate spike', async () => {
    // Baseline error rates 0.05 each, current 0.5 => spike
    const baseline = Array.from({ length: 10 }, () => ({
      bucket: new Date(),
      total: 100,
      errorTotal: 5,
    })); // 0.05
    const requested = [
      {
        bucket: new Date('2025-01-10T00:00:00.000Z'),
        total: 100,
        errorTotal: 50,
      },
    ]; // 0.5
    repo.getBucketStats.mockImplementation(async (_o, _p, from) => {
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(
      res.anomalies.some(
        (a) => a.metric === 'error_rate' && a.direction === 'spike',
      ),
    ).toBe(true);
  });

  it('error rate drop', async () => {
    // Baseline 0.5, current 0.05 => drop
    const baseline = Array.from({ length: 10 }, () => ({
      bucket: new Date(),
      total: 100,
      errorTotal: 50,
    })); // 0.5
    const requested = [
      {
        bucket: new Date('2025-01-10T00:00:00.000Z'),
        total: 100,
        errorTotal: 5,
      },
    ]; // 0.05
    repo.getBucketStats.mockImplementation(async (_o, _p, from) => {
      if (from.toISOString() === '2025-01-10T00:00:00.000Z')
        return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(
      res.anomalies.some(
        (a) => a.metric === 'error_rate' && a.direction === 'drop',
      ),
    ).toBe(true);
  });

  it('severity mapping medium/high/critical', () => {
    expect(utils.getSeverity(3)).toBe('medium');
    expect(utils.getSeverity(3.9)).toBe('medium');
    expect(utils.getSeverity(4)).toBe('high');
    expect(utils.getSeverity(4.9)).toBe('high');
    expect(utils.getSeverity(5)).toBe('critical');
    expect(utils.getSeverity(2.9)).toBeNull();
  });

  it('zero stddev handling', () => {
    expect(utils.calculateZScore(10, 10, 0)).toBe(0);
    expect(utils.calculateZScore(20, 10, 0)).toBe(10);
    expect(utils.calculateZScore(5, 10, 0)).toBe(-10);
  });

  it('deterministic reason generation', () => {
    const r1 = utils.generateReason('log_volume', 4.86, 'spike');
    expect(r1).toBe(
      'Log volume was 4.86 standard deviations above the 7-day baseline.',
    );
    const r2 = utils.generateReason('error_rate', -3.4, 'drop');
    expect(r2).toBe(
      'Error rate was 3.40 standard deviations below the 7-day baseline.',
    );
  });

  it('deterministic anomalyId', () => {
    const id1 = utils.generateAnomalyId(
      'proj-1',
      '2025-01-01T00:00:00.000Z',
      'log_volume',
      'spike',
    );
    const id2 = utils.generateAnomalyId(
      'proj-1',
      '2025-01-01T00:00:00.000Z',
      'log_volume',
      'spike',
    );
    expect(id1).toBe(id2);
    const id3 = utils.generateAnomalyId(
      'proj-1',
      '2025-01-01T00:00:00.000Z',
      'log_volume',
      'drop',
    );
    expect(id1).not.toBe(id3);
  });

  it('empty requested returns no anomalies', async () => {
    const baseline = mockBaselineVolumes(10, 20);
    const requested: any[] = []; // no buckets? but our repo will generate hourly buckets even empty; however we mock empty to test
    repo.getBucketStats.mockImplementation(async (_o, _p, from) => {
      if (from.toISOString().startsWith('2025-01-10')) return requested as any;
      return baseline as any;
    });
    const res = await service.getAnomalies('org-1', 'proj-1', {
      from: '2025-01-10T00:00:00.000Z',
      to: '2025-01-10T01:00:00.000Z',
    });
    expect(res.anomalies).toEqual([]);
  });

  it('standard deviation calculation', () => {
    const mean = utils.calculateMean([2, 4, 4, 4, 5, 5, 7, 9]); // 5
    expect(mean).toBe(5);
    const std = utils.calculateStdDev([2, 4, 4, 4, 5, 5, 7, 9], mean);
    expect(std).toBeCloseTo(2);
  });
});
