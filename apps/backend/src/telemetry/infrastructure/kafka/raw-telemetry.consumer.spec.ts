/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { RawTelemetryConsumer } from './raw-telemetry.consumer';

describe('RawTelemetryConsumer', () => {
  let consumer: RawTelemetryConsumer;
  let subscriber: { subscribe: jest.Mock };
  let normalizer: { normalize: jest.Mock };
  let sink: { emit: jest.Mock };
  let logger: {
    info: jest.Mock;
    debug: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    setContext: jest.Mock;
  };

  const makeRaw = (overrides: Partial<Record<string, unknown>> = {}) => ({
    eventId: 'e1',
    ingestionId: 'i1',
    organizationId: 'org-1',
    projectId: 'proj-1',
    apiKeyId: 'key-1',
    timestamp: new Date().toISOString(),
    ingestedAt: new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    source: { service: 'api', collector: 'api' },
    payload: { level: 'info', message: 'hi' },
    v: 1,
    ...overrides,
  });

  beforeEach(() => {
    subscriber = { subscribe: jest.fn().mockResolvedValue(undefined) };
    normalizer = {
      normalize: jest.fn().mockImplementation((raw: unknown) => ({
        ...raw,
        normalizedAt: new Date().toISOString(),
      })),
    };
    sink = { emit: jest.fn().mockResolvedValue(undefined) };
    logger = {
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      setContext: jest.fn(),
    };
    consumer = new RawTelemetryConsumer(
      subscriber,
      normalizer,
      sink,
      logger as never,
    );
  });

  it('subscribes to telemetry.raw with group telemetry-normalizer', async () => {
    await consumer.onModuleInit();
    expect(subscriber.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'telemetry.raw',
        groupId: 'telemetry-normalizer',
      }),
    );
  });

  it('valid event → normalize → emit → success', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    const raw = makeRaw();
    await handler.handle(raw, {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '0',
    });
    expect(normalizer.normalize).toHaveBeenCalledWith(raw);
    expect(sink.emit).toHaveBeenCalled();
  });

  it('malformed JSON already skipped by runner — consumer handles null payload as malformed', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(null, {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '1',
    });
    expect(normalizer.normalize).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'malformed' }),
      expect.any(String),
    );
  });

  it('unsupported version → skip', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(makeRaw({ v: 2 }), {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '2',
    });
    expect(normalizer.normalize).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'unsupported_version' }),
      expect.any(String),
    );
  });

  it('invalid payload (missing message) → skip', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(makeRaw({ payload: {} }), {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '3',
    });
    expect(normalizer.normalize).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'invalid_payload' }),
      expect.any(String),
    );
  });

  it('normalizer failure → logged, not rethrown (log-and-skip)', async () => {
    normalizer.normalize.mockImplementation(() => {
      throw new Error('normalize boom');
    });
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await expect(
      handler.handle(makeRaw(), {
        topic: 'telemetry.raw',
        partition: 0,
        offset: '4',
      }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' }),
      expect.any(String),
    );
    expect(sink.emit).not.toHaveBeenCalled();
  });

  it('sink failure → logged, not rethrown', async () => {
    sink.emit.mockRejectedValue(new Error('Kafka down'));
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await expect(
      handler.handle(makeRaw(), {
        topic: 'telemetry.raw',
        partition: 0,
        offset: '5',
      }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' }),
      expect.any(String),
    );
  });

  it('preserves projectId key — sink called with normalized projectId', async () => {
    const raw = makeRaw({ projectId: 'proj-xyz', organizationId: 'org-xyz' });
    normalizer.normalize.mockReturnValue({
      eventId: 'e1',
      projectId: 'proj-xyz',
      organizationId: 'org-xyz',
      v: 1,
    });
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(raw, {
      topic: 'telemetry.raw',
      partition: 1,
      offset: '10',
    });
    const emitted = sink.emit.mock.calls[0][0];
    expect(emitted.projectId).toBe('proj-xyz');
    expect(emitted.organizationId).toBe('org-xyz');
  });
});
