/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { BadRequestException } from '@nestjs/common';
import { AnomalyQueryService } from './anomaly-query.service';
import { encodeCursor } from './cursor';

describe('AnomalyQueryService', () => {
  let repo: { listByProject: jest.Mock };
  let persistence: { detectAndPersist: jest.Mock };
  let service: AnomalyQueryService;

  beforeEach(() => {
    repo = { listByProject: jest.fn().mockResolvedValue([]) };
    persistence = {
      detectAndPersist: jest
        .fn()
        .mockResolvedValue({ persisted: [], duplicates: 0 }),
    };
    service = new AnomalyQueryService(repo as any, persistence as any);
  });

  it('defaults to 24h window and 50 limit', async () => {
    await service.list('org-1', 'proj-1', {});
    expect(persistence.detectAndPersist).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.any(String),
      expect.any(String),
    );
    expect(repo.listByProject).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({ limit: 50 }),
    );
    const call = repo.listByProject.mock.calls[0][2];
    expect(call.from.getTime()).toBeLessThan(call.to.getTime());
    expect(call.to.getTime() - call.from.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('filters by metric/severity/direction', async () => {
    await service.list('org-1', 'proj-1', {
      metric: 'log_volume',
      severity: 'critical',
      direction: 'spike',
    });
    expect(repo.listByProject).toHaveBeenCalledWith(
      'org-1',
      'proj-1',
      expect.objectContaining({
        metric: 'log_volume',
        severity: 'critical',
        direction: 'spike',
      }),
    );
  });

  it('validates limit', async () => {
    await expect(
      service.list('org-1', 'proj-1', { limit: 200 as any }),
    ).rejects.toThrow(BadRequestException);
  });

  it('encodes nextCursor when more than limit', async () => {
    const now = new Date();
    const rows = Array.from({ length: 51 }, (_, i) => ({
      id: `00000000-0000-4000-a000-${String(i).padStart(12, '0')}`,
      organizationId: 'org-1',
      projectId: 'proj-1',
      anomalyId: 'a'.repeat(64),
      timestamp: new Date(now.getTime() - i * 1000),
      metric: 'log_volume',
      value: 100,
      baselineMean: 10,
      baselineStdDev: 0,
      zScore: 10,
      direction: 'spike',
      severity: 'critical',
      reason: 'r',
      createdAt: now,
    }));
    repo.listByProject.mockResolvedValue(rows);
    const res = await service.list('org-1', 'proj-1', { limit: 50 });
    expect(res.items).toHaveLength(50);
    expect(res.nextCursor).toBeDefined();
    const decoded = JSON.parse(
      Buffer.from(res.nextCursor!, 'base64url').toString(),
    );
    expect(decoded.id).toBe(rows[49].id);
  });

  it('returns nextCursor null when no more', async () => {
    repo.listByProject.mockResolvedValue([
      {
        id: 'id-1',
        organizationId: 'org-1',
        projectId: 'proj-1',
        anomalyId: 'a'.repeat(64),
        timestamp: new Date(),
        metric: 'log_volume',
        value: 100,
        baselineMean: 10,
        baselineStdDev: 0,
        zScore: 10,
        direction: 'spike',
        severity: 'critical',
        reason: 'r',
        createdAt: new Date(),
      },
    ]);
    const res = await service.list('org-1', 'proj-1', { limit: 50 });
    expect(res.nextCursor).toBeNull();
  });

  it('decodes cursor correctly', async () => {
    const cursor = encodeCursor({
      timestamp: new Date('2025-01-01T00:00:00.000Z').toISOString(),
      id: '11111111-1111-4111-8111-111111111111',
    });
    await service.list('org-1', 'proj-1', { cursor, limit: 10 });
    expect(repo.listByProject).toHaveBeenCalledWith(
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
      service.list('org-1', 'proj-1', { cursor: 'not-base64' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('tenant scoping', async () => {
    await service.list('org-A', 'proj-B', {});
    expect(repo.listByProject).toHaveBeenCalledWith(
      'org-A',
      'proj-B',
      expect.anything(),
    );
    expect(persistence.detectAndPersist).toHaveBeenCalledWith(
      'org-A',
      'proj-B',
      expect.any(String),
      expect.any(String),
    );
  });

  it('rejects >30d window', async () => {
    await expect(
      service.list('org-1', 'proj-1', {
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects from >= to', async () => {
    await expect(
      service.list('org-1', 'proj-1', {
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
