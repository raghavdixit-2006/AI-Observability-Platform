import { PinoLogger } from 'nestjs-pino';
import type { MessageSubscriber } from '../../../messaging/message-consumer.port';
import type { TelemetryClassifier } from '../../domain/telemetry-classifier.port';
import type { TelemetryClassificationRepository } from '../../domain/telemetry-classification.repository.port';
import { TelemetryClassificationConsumer } from './telemetry-classification.consumer';

describe('TelemetryClassificationConsumer', () => {
  let consumer: TelemetryClassificationConsumer;
  let mockSubscriber: jest.Mocked<MessageSubscriber>;
  let mockClassifier: jest.Mocked<TelemetryClassifier>;
  let mockRepo: jest.Mocked<TelemetryClassificationRepository>;
  let mockLogger: jest.Mocked<PinoLogger>;

  beforeEach(() => {
    mockSubscriber = {
      subscribe: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MessageSubscriber>;

    mockClassifier = {
      classify: jest.fn().mockResolvedValue({
        label: 'ERROR',
        isError: true,
        confidence: 0.92,
        modelName: 'log-classifier',
        modelVersion: '1.0.0',
        classifiedAt: new Date().toISOString(),
        latencyMs: 15,
      }),
    };

    mockRepo = {
      create: jest.fn().mockResolvedValue({} as any),
      findByProjectAndEventId: jest.fn(),
    };

    mockLogger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    } as unknown as jest.Mocked<PinoLogger>;

    consumer = new TelemetryClassificationConsumer(
      mockSubscriber,
      mockClassifier,
      mockRepo,
      mockLogger,
    );
  });

  const validEvent = {
    eventId: 'evt-1',
    ingestionId: 'ing-1',
    organizationId: 'org-1',
    projectId: 'proj-1',
    timestamp: '2026-11-12T00:00:00.000Z',
    ingestedAt: '2026-11-12T00:00:00.100Z',
    normalizedAt: '2026-11-12T00:00:00.120Z',
    source: { service: 'payment-service', collector: 'api' },
    level: 'error',
    message: 'Payment gateway timeout',
    v: 1,
  };

  const metadata = {
    topic: 'telemetry.normalized',
    partition: 0,
    offset: '10',
  };

  it('subscribes onModuleInit', async () => {
    await consumer.onModuleInit();
    expect(mockSubscriber.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'telemetry.normalized',
        groupId: 'telemetry-classifier',
      }),
    );
  });

  it('classifies valid normalized event and persists to repository', async () => {
    await consumer.handle(validEvent, metadata);

    expect(mockClassifier.classify).toHaveBeenCalledWith('Payment gateway timeout');
    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        organizationId: 'org-1',
        projectId: 'proj-1',
        modelName: 'log-classifier',
        modelVersion: '1.0.0',
        classification: 'ERROR',
        isError: true,
        confidence: 0.92,
        latencyMs: 15,
      }),
    );

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.success).toBe(1);
    expect(metrics.failure).toBe(0);
    expect(metrics.skipped).toBe(0);
  });

  it('skips empty, whitespace, or (empty) messages without invoking classifier or repo', async () => {
    const emptyEvent = { ...validEvent, message: '   ' };
    await consumer.handle(emptyEvent, metadata);

    const placeholderEvent = { ...validEvent, message: '(empty)' };
    await consumer.handle(placeholderEvent, metadata);

    expect(mockClassifier.classify).not.toHaveBeenCalled();
    expect(mockRepo.create).not.toHaveBeenCalled();

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(2);
    expect(metrics.skipped).toBe(2);
    expect(metrics.success).toBe(0);
  });

  it('skips malformed or unsupported version payloads (validationFailure)', async () => {
    await consumer.handle(null, metadata);
    await consumer.handle({ ...validEvent, v: 2 }, metadata);
    await consumer.handle({ ...validEvent, eventId: '' }, metadata);

    expect(mockClassifier.classify).not.toHaveBeenCalled();
    expect(mockRepo.create).not.toHaveBeenCalled();

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(3);
    expect(metrics.validationFailure).toBe(3);
  });

  it('handles classifier failure gracefully (ADR-0001 log-and-skip)', async () => {
    mockClassifier.classify.mockRejectedValue(new Error('Connection refused'));

    await expect(consumer.handle(validEvent, metadata)).resolves.not.toThrow();

    expect(mockRepo.create).not.toHaveBeenCalled();
    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.failure).toBe(1);
    expect(metrics.success).toBe(0);
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        reason: 'Connection refused',
      }),
      expect.stringContaining('Telemetry classification failed'),
    );
  });

  it('handles database failure gracefully (ADR-0001 log-and-skip)', async () => {
    mockRepo.create.mockRejectedValue(new Error('PostgreSQL connection terminated'));

    await expect(consumer.handle(validEvent, metadata)).resolves.not.toThrow();

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.failure).toBe(1);
    expect(metrics.success).toBe(0);
    expect(mockLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        reason: 'PostgreSQL connection terminated',
      }),
      expect.stringContaining('Telemetry classification failed'),
    );
  });
});
