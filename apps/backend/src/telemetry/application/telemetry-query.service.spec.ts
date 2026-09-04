/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { BadRequestException } from '@nestjs/common';
import { TelemetryQueryService } from './telemetry-query.service';
import { encodeCursor } from './cursor';

describe('TelemetryQueryService', () => {
  let repo: { findMany: jest.Mock };
  let service: TelemetryQueryService;

  beforeEach(() => {
    repo = { findMany: jest.fn().mockResolvedValue([]) };
    service = new TelemetryQueryService(repo as never);
  });

  it('defaults to 24h window and 50 limit', async () => {
    await service.query('org-1', 'proj-1', {});
    expect(repo.findMany).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        limit: 50,
        from: expect.any(Date),
        to: expect.any(Date),
      }),
    );
    const call = repo.findMany.mock.calls[0][2];
    expect(call.to.getTime() - call.from.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('uses explicit from/to', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-02T00:00:00.000Z';
    await service.query('org-1', 'proj-1', { from, to });
    expect(repo.findMany).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        from: new Date(from),
        to: new Date(to),
      }),
    );
  });

  it('from only uses now as to', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-01-10T00:00:00.000Z'));
    await service.query('org-1', 'proj-1', {
      from: '2025-01-09T00:00:00.000Z',
    });
    const call = repo.findMany.mock.calls[0][2];
    expect(call.to).toEqual(new Date('2025-01-10T00:00:00.000Z'));
    jest.useRealTimers();
  });

  it('to only uses 24h lookback', async () => {
    const to = '2025-01-10T00:00:00.000Z';
    await service.query('org-1', 'proj-1', { to });
    const call = repo.findMany.mock.calls[0][2];
    expect(call.from).toEqual(new Date('2025-01-09T00:00:00.000Z'));
  });

  it('rejects from >= to', async () => {
    await expect(
      service.query('org-1', 'proj-1', {
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects >30d window', async () => {
    await expect(
      service.query('org-1', 'proj-1', {
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('validates level', async () => {
    await service.query('org-1', 'proj-1', { level: 'info' });
    expect(repo.findMany).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({ level: 'info' }),
    );
  });

  it('encodes nextCursor when more than limit', async () => {
    const now = new Date();
    const rows = Array.from({ length: 51 }, (_, i) => ({
      id: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`,
      organizationId: 'org-1',
      projectId: 'proj-1',
      eventId: `e${i}`,
      ingestionId: 'ing',
      timestamp: new Date(now.getTime() - i * 1000),
      ingestedAt: now,
      level: 'info',
      message: `m${i}`,
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: now,
    }));
    repo.findMany.mockResolvedValue(rows);
    const result = await service.query('org-1', 'proj-1', { limit: 50 });
    expect(result.data).toHaveLength(50);
    expect(result.nextCursor).toBeDefined();
    // Decode cursor should give last returned row
    const decoded = JSON.parse(
      Buffer.from(result.nextCursor!, 'base64url').toString(),
    );
    expect(decoded.id).toBe(rows[49].id);
  });

  it('returns nextCursor null when no more', async () => {
    repo.findMany.mockResolvedValue([
      {
        id: 'id-1',
        organizationId: 'org-1',
        projectId: 'proj-1',
        eventId: 'e1',
        ingestionId: 'ing',
        timestamp: new Date(),
        ingestedAt: new Date(),
        level: 'info',
        message: 'm',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: new Date(),
      },
    ]);
    const result = await service.query('org-1', 'proj-1', { limit: 50 });
    expect(result.nextCursor).toBeNull();
  });

  it('decodes cursor correctly', async () => {
    const cursor = encodeCursor({
      timestamp: new Date('2025-01-01T00:00:00.000Z').toISOString(),
      id: '11111111-1111-4111-8111-111111111111',
    });
    await service.query('org-1', 'proj-1', { cursor, limit: 10 });
    expect(repo.findMany).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        cursor: {
          timestamp: '2025-01-01T00:00:00.000Z',
          id: '11111111-1111-4111-8111-111111111111',
        },
      }),
    );
  });

  it('rejects invalid cursor', async () => {
    await expect(
      service.query('org-1', 'proj-1', { cursor: 'not-base64' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('maps response without org/project', async () => {
    const now = new Date();
    repo.findMany.mockResolvedValue([
      {
        id: 'db-id',
        organizationId: 'org-1',
        projectId: 'proj-1',
        eventId: 'evt-1',
        ingestionId: 'ing-1',
        timestamp: now,
        ingestedAt: now,
        level: 'error',
        message: 'boom',
        service: 'worker',
        traceId: 'abc',
        spanId: null,
        attributes: { foo: 'bar' },
        createdAt: now,
      },
    ]);
    const result = await service.query('org-1', 'proj-1', {});
    expect(result.data[0]).toEqual(
      expect.objectContaining({
        id: 'db-id',
        eventId: 'evt-1',
        ingestionId: 'ing-1',
        level: 'error',
        message: 'boom',
        service: 'worker',
        traceId: 'abc',
        spanId: null,
        attributes: { foo: 'bar' },
      }),
    );
    expect(
      (result.data[0] as Record<string, unknown>).organizationId,
    ).toBeUndefined();
    expect(
      (result.data[0] as Record<string, unknown>).projectId,
    ).toBeUndefined();
  });
});
