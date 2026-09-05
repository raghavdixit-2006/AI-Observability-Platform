/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { NormalizedTelemetryConsumer } from './normalized-telemetry.consumer';

describe('NormalizedTelemetryConsumer', () => {
  let consumer: NormalizedTelemetryConsumer;
  let subscriber: { subscribe: jest.Mock };
  let persistenceService: { persist: jest.Mock };
  let logger: {
    info: jest.Mock;
    debug: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    setContext: jest.Mock;
  };

  const makeNormalized = (overrides: Record<string, unknown> = {}) => ({
    eventId: 'e1',
    ingestionId: 'i1',
    organizationId: 'org-1',
    projectId: 'proj-1',
    timestamp: new Date().toISOString(),
    ingestedAt: new Date().toISOString(),
    normalizedAt: new Date().toISOString(),
    source: { service: 'api', collector: 'api' },
    level: 'info',
    message: 'hi',
    v: 1,
    ...overrides,
  });

  beforeEach(() => {
    subscriber = { subscribe: jest.fn().mockResolvedValue(undefined) };
    persistenceService = {
      persist: jest.fn().mockResolvedValue({ persisted: true }),
    };
    logger = {
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      setContext: jest.fn(),
    };
    consumer = new NormalizedTelemetryConsumer(
      subscriber,
      persistenceService as never,
      logger as never,
    );
  });

  it('subscribes to telemetry.normalized with group telemetry-persistence', async () => {
    await consumer.onModuleInit();
    expect(subscriber.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'telemetry.normalized',
        groupId: 'telemetry-persistence',
      }),
    );
  });

  it('valid message → persistence', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    const event = makeNormalized();
    await handler.handle(event, {
      topic: 'telemetry.normalized',
      partition: 0,
      offset: '0',
    });
    expect(persistenceService.persist).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' }),
    );
  });

  it('malformed → warn + skip', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(null, {
      topic: 'telemetry.normalized',
      partition: 0,
      offset: '1',
    });
    expect(persistenceService.persist).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'malformed' }),
      expect.any(String),
    );
  });

  it('unsupported version → skip', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(makeNormalized({ v: 2 }), {
      topic: 'telemetry.normalized',
      partition: 0,
      offset: '2',
    });
    expect(persistenceService.persist).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'unsupported_version' }),
      expect.any(String),
    );
  });

  it('invalid normalized event → skip', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await handler.handle(
      { v: 1, eventId: null },
      { topic: 'telemetry.normalized', partition: 0, offset: '3' },
    );
    expect(persistenceService.persist).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'invalid_payload' }),
      expect.any(String),
    );
  });

  it('persistence success → no throw', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await expect(
      handler.handle(makeNormalized(), {
        topic: 'telemetry.normalized',
        partition: 0,
        offset: '4',
      }),
    ).resolves.toBeUndefined();
    expect(logger.debug).toHaveBeenCalled();
  });

  it('duplicate → successful/idempotent (persistence returns duplicate)', async () => {
    persistenceService.persist.mockResolvedValue({
      persisted: false,
      duplicate: true,
    });
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await expect(
      handler.handle(makeNormalized(), {
        topic: 'telemetry.normalized',
        partition: 0,
        offset: '5',
      }),
    ).resolves.toBeUndefined();
    // Should not increment failure, just success path
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('database failure → processing_failure', async () => {
    persistenceService.persist.mockRejectedValue(new Error('db down'));
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    await expect(
      handler.handle(makeNormalized(), {
        topic: 'telemetry.normalized',
        partition: 0,
        offset: '6',
      }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: 'e1' }),
      expect.any(String),
    );
  });

  it('never leaks secrets in logs', async () => {
    await consumer.onModuleInit();
    const handler = subscriber.subscribe.mock.calls[0][0];
    const event = makeNormalized();
    // Ensure even if event had a fake rawKey (should never happen), it's not logged
    (event as unknown as Record<string, unknown>).rawKey = 'ak_live_secret';
    await handler.handle(event, {
      topic: 'telemetry.normalized',
      partition: 0,
      offset: '7',
    });
    const logged =
      JSON.stringify(logger.debug.mock.calls) +
      JSON.stringify(logger.warn.mock.calls) +
      JSON.stringify(logger.error.mock.calls);
    expect(logged).not.toContain('ak_live');
  });
});
