/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { IngestionService } from './ingestion.service';
import { TELEMETRY_RAW_TOPIC } from '../domain/raw-telemetry.event';

describe('IngestionService', () => {
  let publisher: { publish: jest.Mock };
  let logger: { info: jest.Mock; setContext: jest.Mock };
  let service: IngestionService;

  beforeEach(() => {
    publisher = { publish: jest.fn().mockResolvedValue(undefined) };
    logger = { info: jest.fn(), setContext: jest.fn() };
    service = new IngestionService(publisher, logger as never);
  });

  it('publishes one Kafka message per log with projectId as key', async () => {
    const result = await service.ingest(
      {
        apiKeyId: 'key-1',
        projectId: 'proj-1',
        organizationId: 'org-1',
        ip: '10.0.0.1',
      },
      [
        { message: 'hello', level: 'info', service: 'api' },
        { message: 'world', level: 'error' },
      ],
    );

    expect(result.ingested).toBe(2);
    expect(result.ingestionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(publisher.publish).toHaveBeenCalledTimes(2);
    expect(publisher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        topic: TELEMETRY_RAW_TOPIC,
        key: 'proj-1',
        payload: expect.objectContaining({
          organizationId: 'org-1',
          projectId: 'proj-1',
          apiKeyId: 'key-1',
        }),
      }),
    );
  });

  it('generates unique eventId per log and shared ingestionId', async () => {
    await service.ingest(
      { apiKeyId: 'k1', projectId: 'p1', organizationId: 'o1' },
      [
        { message: 'a', level: 'info' },
        { message: 'b', level: 'info' },
      ],
    );

    const call1 = publisher.publish.mock.calls[0][0].payload;
    const call2 = publisher.publish.mock.calls[1][0].payload;
    expect(call1.eventId).not.toBe(call2.eventId);
    expect(call1.ingestionId).toBe(call2.ingestionId);
    expect(call1.v).toBe(1);
  });

  it('never puts raw API key into Kafka payload', async () => {
    await service.ingest(
      { apiKeyId: 'k1', projectId: 'p1', organizationId: 'o1' },
      [{ message: 'test', level: 'info' }],
    );
    const payload = publisher.publish.mock.calls[0][0].payload;
    const str = JSON.stringify(payload);
    expect(str).not.toContain('ak_');
    expect(payload).not.toHaveProperty('rawKey');
    expect(payload).not.toHaveProperty('apiKey');
  });

  it('uses organization/project from context, not from log', async () => {
    await service.ingest(
      {
        apiKeyId: 'k-real',
        projectId: 'proj-real',
        organizationId: 'org-real',
      },
      [
        {
          message: 'hi',
          level: 'info',
          attributes: {
            organizationId: 'org-fake',
            projectId: 'proj-fake',
          },
        },
      ],
    );
    const payload = publisher.publish.mock.calls[0][0].payload;
    expect(payload.organizationId).toBe('org-real');
    expect(payload.projectId).toBe('proj-real');
    // attributes are preserved but top-level org/project are from context
    expect(payload.payload.attributes.organizationId).toBe('org-fake'); // if smuggled inside attributes, it's just data, not trusted
  });

  it('preserves ingestion timestamp and resolves client timestamp', async () => {
    const clientTime = new Date(Date.now() - 10000).toISOString();
    await service.ingest(
      { apiKeyId: 'k1', projectId: 'p1', organizationId: 'o1' },
      [{ message: 'm', level: 'info', timestamp: clientTime }],
    );
    const payload = publisher.publish.mock.calls[0][0].payload;
    expect(payload.timestamp).toBe(clientTime);
    expect(payload.ingestedAt).toBeDefined();
    expect(new Date(payload.ingestedAt).getTime()).toBeGreaterThan(
      Date.parse(clientTime),
    );
  });

  it('propagates publisher failure without false success', async () => {
    publisher.publish.mockRejectedValueOnce(new Error('Kafka down'));
    await expect(
      service.ingest(
        { apiKeyId: 'k1', projectId: 'p1', organizationId: 'o1' },
        [{ message: 'm', level: 'info' }],
      ),
    ).rejects.toThrow('Kafka down');
  });
});
