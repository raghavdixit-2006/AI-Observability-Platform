/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { BadRequestException } from '@nestjs/common';
import { TelemetryAnalyticsService } from './telemetry-analytics.service';

describe('TelemetryAnalyticsService', () => {
  let repo: { getOverview: jest.Mock };
  let service: TelemetryAnalyticsService;

  beforeEach(() => {
    repo = {
      getOverview: jest.fn().mockResolvedValue({
        from: new Date('2025-01-01T00:00:00.000Z'),
        to: new Date('2025-01-02T00:00:00.000Z'),
        totalLogs: 5,
        levels: { debug: 1, info: 2, warn: 0, error: 1, fatal: 1 },
        errorRate: 0.4,
        services: [{ service: 'api', count: 3, errorCount: 1 }],
        timeline: [
          {
            timestamp: new Date('2025-01-01T00:00:00.000Z'),
            count: 5,
            errorCount: 2,
          },
        ],
      }),
    };
    service = new TelemetryAnalyticsService(repo);
  });

  it('defaults to 24h window', async () => {
    await service.getOverview('org-1', 'proj-1', {});
    expect(repo.getOverview).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        from: expect.any(Date),
        to: expect.any(Date),
      }),
    );
    const call = repo.getOverview.mock.calls[0][2];
    expect(call.to.getTime() - call.from.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('uses explicit from/to', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-02T00:00:00.000Z';
    await service.getOverview('org-1', 'proj-1', { from, to });
    expect(repo.getOverview).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        from: new Date(from),
        to: new Date(to),
      }),
    );
  });

  it('accepts exactly 30-day window', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-31T00:00:00.000Z'; // 30 days
    await expect(
      service.getOverview('org-1', 'proj-1', { from, to }),
    ).resolves.toBeDefined();
  });

  it('rejects >30d window', async () => {
    await expect(
      service.getOverview('org-1', 'proj-1', {
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects from == to', async () => {
    const ts = '2025-01-01T00:00:00.000Z';
    await expect(
      service.getOverview('org-1', 'proj-1', { from: ts, to: ts }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects from > to', async () => {
    await expect(
      service.getOverview('org-1', 'proj-1', {
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid from', async () => {
    await expect(
      service.getOverview('org-1', 'proj-1', { from: 'not-a-date' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid to', async () => {
    await expect(
      service.getOverview('org-1', 'proj-1', { to: 'not-a-date' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('from only uses now as to', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
    await service.getOverview('org-1', 'proj-1', {
      from: '2025-01-09T00:00:00.000Z',
    });
    const call = repo.getOverview.mock.calls[0][2];
    expect(call.to).toEqual(new Date('2025-01-10T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('to only uses 24h lookback', async () => {
    const to = '2025-01-10T00:00:00.000Z';
    await service.getOverview('org-1', 'proj-1', { to });
    const call = repo.getOverview.mock.calls[0][2];
    expect(call.from).toEqual(new Date('2025-01-09T00:00:00.000Z'));
  });

  it('returns mapped DTO with ISO strings', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-02T00:00:00.000Z';
    repo.getOverview.mockResolvedValue({
      from: new Date(from),
      to: new Date(to),
      totalLogs: 0,
      levels: { debug: 0, info: 0, warn: 0, error: 0, fatal: 0 },
      errorRate: 0,
      services: [],
      timeline: [],
    });
    const result = await service.getOverview('org-1', 'proj-1', { from, to });
    expect(result.from).toBe(from);
    expect(result.to).toBe(to);
    expect(result.totalLogs).toBe(0);
    expect(result.levels).toEqual({
      debug: 0,
      info: 0,
      warn: 0,
      error: 0,
      fatal: 0,
    });
    expect(result.errorRate).toBe(0);
    expect(result.services).toEqual([]);
    expect(result.timeline).toEqual([]);
  });

  it('passes tenant scoping to repo', async () => {
    await service.getOverview('org-A', 'proj-B', {
      from: '2025-01-01T00:00:00.000Z',
      to: '2025-01-02T00:00:00.000Z',
    });
    expect(repo.getOverview).toHaveBeenCalledWith(
      'org-A',
      'proj-B',
      expect.anything(),
    );
  });
});
