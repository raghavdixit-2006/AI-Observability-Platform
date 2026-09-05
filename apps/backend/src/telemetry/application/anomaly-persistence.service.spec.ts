import { AnomalyPersistenceService } from './anomaly-persistence.service';

describe('AnomalyPersistenceService', () => {
  let anomalyRepo: { create: jest.Mock; findByAnomalyId: jest.Mock };
  let detector: { getAnomalies: jest.Mock };
  let service: AnomalyPersistenceService;
  let logger: any;

  const orgId = 'org-1';
  const projId = 'proj-1';

  beforeEach(() => {
    anomalyRepo = {
      create: jest.fn(),
      findByAnomalyId: jest.fn(),
    };
    detector = {
      getAnomalies: jest.fn(),
    };
    logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    service = new AnomalyPersistenceService(
      anomalyRepo as any,
      detector as any,
      logger,
    );
  });

  it('persists detected anomalies', async () => {
    const anomaly = {
      anomalyId: 'a'.repeat(64),
      timestamp: new Date('2025-01-01T00:00:00.000Z'),
      metric: 'log_volume' as const,
      value: 100,
      baselineMean: 10,
      baselineStdDev: 0,
      zScore: 10,
      direction: 'spike' as const,
      severity: 'critical' as const,
      reason: 'r',
    };
    detector.getAnomalies.mockResolvedValue({
      anomalies: [anomaly],
      from: '2025-01-01',
      to: '2025-01-02',
      bucketSize: '1h',
    });
    anomalyRepo.create.mockResolvedValue({
      id: '1',
      organizationId: orgId,
      projectId: projId,
      ...anomaly,
      createdAt: new Date(),
    });

    const res = await service.detectAndPersist(
      orgId,
      projId,
      '2025-01-01T00:00:00.000Z',
      '2025-01-02T00:00:00.000Z',
    );
    expect(res.persisted).toHaveLength(1);
    expect(res.duplicates).toBe(0);
    expect(anomalyRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: orgId,
        projectId: projId,
        anomalyId: anomaly.anomalyId,
      }),
    );
  });

  it('treats duplicate 23505 as idempotent', async () => {
    const anomaly = {
      anomalyId: 'b'.repeat(64),
      timestamp: new Date('2025-01-01T00:00:00.000Z'),
      metric: 'log_volume' as const,
      value: 100,
      baselineMean: 10,
      baselineStdDev: 0,
      zScore: 10,
      direction: 'spike' as const,
      severity: 'critical' as const,
      reason: 'r',
    };
    detector.getAnomalies.mockResolvedValue({
      anomalies: [anomaly],
      from: '2025-01-01',
      to: '2025-01-02',
      bucketSize: '1h',
    });
    const err = Object.assign(new Error('duplicate'), { code: '23505' });
    anomalyRepo.create.mockRejectedValue(err);
    const existing = {
      id: '1',
      organizationId: orgId,
      projectId: projId,
      ...anomaly,
      createdAt: new Date(),
    };
    anomalyRepo.findByAnomalyId.mockResolvedValue(existing);

    const res = await service.detectAndPersist(
      orgId,
      projId,
      '2025-01-01T00:00:00.000Z',
      '2025-01-02T00:00:00.000Z',
    );
    expect(res.persisted).toHaveLength(1);
    expect(res.duplicates).toBe(1);
    expect(anomalyRepo.findByAnomalyId).toHaveBeenCalledWith(
      orgId,
      projId,
      anomaly.anomalyId,
    );
  });

  it('handles empty detection', async () => {
    detector.getAnomalies.mockResolvedValue({
      anomalies: [],
      from: '2025-01-01',
      to: '2025-01-02',
      bucketSize: '1h',
    });
    const res = await service.detectAndPersist(
      orgId,
      projId,
      '2025-01-01T00:00:00.000Z',
      '2025-01-02T00:00:00.000Z',
    );
    expect(res.persisted).toEqual([]);
    expect(res.duplicates).toBe(0);
    expect(anomalyRepo.create).not.toHaveBeenCalled();
  });

  it('propagates non-duplicate errors', async () => {
    const anomaly = {
      anomalyId: 'c'.repeat(64),
      timestamp: new Date(),
      metric: 'log_volume' as const,
      value: 100,
      baselineMean: 10,
      baselineStdDev: 0,
      zScore: 10,
      direction: 'spike' as const,
      severity: 'critical' as const,
      reason: 'r',
    };
    detector.getAnomalies.mockResolvedValue({
      anomalies: [anomaly],
      from: '2025-01-01',
      to: '2025-01-02',
      bucketSize: '1h',
    });
    anomalyRepo.create.mockRejectedValue(new Error('other'));
    await expect(
      service.detectAndPersist(
        orgId,
        projId,
        '2025-01-01T00:00:00.000Z',
        '2025-01-02T00:00:00.000Z',
      ),
    ).rejects.toThrow('other');
  });
});
