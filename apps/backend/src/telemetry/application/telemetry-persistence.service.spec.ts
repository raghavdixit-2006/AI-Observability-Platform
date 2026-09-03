/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { TelemetryPersistenceService } from './telemetry-persistence.service';
import type { NormalizedTelemetryEvent } from '../domain/normalized-telemetry.event';

function makeNormalized(
  overrides: Partial<NormalizedTelemetryEvent> = {},
): NormalizedTelemetryEvent {
  return {
    eventId: '11111111-1111-4111-8111-111111111111',
    ingestionId: '22222222-2222-4222-8222-222222222222',
    organizationId: '00000000-0000-4000-a000-000000000001',
    projectId: '00000000-0000-4000-a000-000000000002',
    timestamp: new Date().toISOString(),
    ingestedAt: new Date().toISOString(),
    normalizedAt: new Date().toISOString(),
    source: { service: 'api', collector: 'api' },
    level: 'info',
    message: 'hello',
    attributes: { foo: 'bar' },
    v: 1,
    ...overrides,
  };
}

describe('TelemetryPersistenceService', () => {
  let repo: { create: jest.Mock };
  let projectRepo: { findByIdAndOrganization: jest.Mock };
  let logger: { debug: jest.Mock; setContext: jest.Mock };
  let service: TelemetryPersistenceService;

  beforeEach(() => {
    repo = { create: jest.fn().mockResolvedValue({ id: 'db-id' }) };
    projectRepo = {
      findByIdAndOrganization: jest.fn().mockResolvedValue({ id: 'proj-1' }),
    };
    logger = { debug: jest.fn(), setContext: jest.fn() };
    service = new TelemetryPersistenceService(
      repo as never,
      projectRepo as never,
      logger as never,
    );
  });

  it('persists valid event with tenant IDs preserved', async () => {
    const event = makeNormalized();
    const result = await service.persist(event);
    expect(result.persisted).toBe(true);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: event.organizationId,
        projectId: event.projectId,
        eventId: event.eventId,
        ingestionId: event.ingestionId,
        level: event.level,
        message: event.message,
        service: event.source.service,
        attributes: event.attributes,
      }),
    );
  });

  it('preserves eventId, ingestionId, timestamp, attributes', async () => {
    const event = makeNormalized({
      eventId: 'aaa',
      ingestionId: 'bbb',
      timestamp: new Date('2025-01-01T00:00:00.000Z').toISOString(),
      attributes: { keep: 'yes', num: 123 },
    });
    await service.persist(event);
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'aaa',
        ingestionId: 'bbb',
        attributes: { keep: 'yes', num: 123 },
      }),
    );
  });

  it('treats duplicate (project_id, event_id) as idempotent success', async () => {
    const err = Object.assign(
      new Error('duplicate key violates unique constraint'),
      { code: '23505' },
    );
    repo.create.mockRejectedValue(err);
    const event = makeNormalized();
    const result = await service.persist(event);
    expect(result.duplicate).toBe(true);
    expect(result.persisted).toBe(false);
  });

  it('propagates non-duplicate DB errors', async () => {
    repo.create.mockRejectedValue(new Error('connection failed'));
    await expect(service.persist(makeNormalized())).rejects.toThrow(
      'connection failed',
    );
  });

  it('rejects when project does not belong to organization', async () => {
    projectRepo.findByIdAndOrganization.mockResolvedValue(null);
    await expect(service.persist(makeNormalized())).rejects.toThrow(
      'project not found',
    );
  });

  it('validates required fields', async () => {
    await expect(
      service.persist(makeNormalized({ organizationId: '' })),
    ).rejects.toThrow('missing tenant');
    await expect(
      service.persist(makeNormalized({ timestamp: 'invalid' })),
    ).rejects.toThrow('invalid timestamp');
  });

  it('never persists apiKeyId', async () => {
    const event = makeNormalized() as unknown as Record<string, unknown>;
    event.apiKeyId = 'should-not-be-persisted';
    await service.persist(event as unknown as NormalizedTelemetryEvent);
    const call = repo.create.mock.calls[0][0];
    expect(call).not.toHaveProperty('apiKeyId');
    expect(call.apiKeyId).toBeUndefined();
  });
});
