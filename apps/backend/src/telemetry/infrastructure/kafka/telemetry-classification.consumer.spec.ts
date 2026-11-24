import { PinoLogger } from 'nestjs-pino';
import type { MessageSubscriber } from '../../../messaging/message-consumer.port';
import type { ErrorNotificationService } from '../../../notifications/application/error-notification.service';
import type { TelemetryClassifier } from '../../domain/telemetry-classifier.port';
import type { TelemetryClassificationRepository } from '../../domain/telemetry-classification.repository.port';
import { TelemetryClassificationConsumer } from './telemetry-classification.consumer';

describe('TelemetryClassificationConsumer', () => {
  let consumer: TelemetryClassificationConsumer;
  let mockSubscriber: jest.Mocked<MessageSubscriber>;
  let mockClassifier: jest.Mocked<TelemetryClassifier>;
  let mockRepo: jest.Mocked<TelemetryClassificationRepository>;
  let mockErrorNotifications: { notify: jest.Mock };
  let mockLogger: jest.Mocked<PinoLogger>;
  let subscribeMock: jest.Mock;
  let classifyMock: jest.Mock;
  let createMock: jest.Mock;
  let loggerErrorMock: jest.Mock;

  beforeEach(() => {
    subscribeMock = jest.fn().mockResolvedValue(undefined);
    mockSubscriber = {
      subscribe: subscribeMock,
    };

    classifyMock = jest.fn().mockResolvedValue({
      label: 'ERROR',
      isError: true,
      confidence: 0.92,
      modelName: 'log-classifier',
      modelVersion: '1.0.0',
      classifiedAt: new Date().toISOString(),
      latencyMs: 15,
    });
    mockClassifier = {
      classify: classifyMock,
    };

    createMock = jest.fn().mockResolvedValue({} as any);
    mockRepo = {
      create: createMock,
      findByProjectAndEventId: jest.fn(),
    };

    const logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    loggerErrorMock = logger.error;
    mockLogger = logger as unknown as jest.Mocked<PinoLogger>;

    mockErrorNotifications = {
      notify: jest.fn().mockResolvedValue(undefined),
    };

    consumer = new TelemetryClassificationConsumer(
      mockSubscriber,
      mockClassifier,
      mockRepo,
      mockErrorNotifications as unknown as ErrorNotificationService,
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
    expect(subscribeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'telemetry.normalized',
        groupId: 'telemetry-classifier',
      }),
    );
  });

  it('classifies valid normalized event and persists to repository', async () => {
    await consumer.handle(validEvent, metadata);

    expect(classifyMock).toHaveBeenCalledWith('Payment gateway timeout');
    expect(createMock).toHaveBeenCalledWith(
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

    expect(mockErrorNotifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        organizationId: 'org-1',
        projectId: 'proj-1',
        service: 'payment-service',
        level: 'error',
        message: 'Payment gateway timeout',
        classification: 'ERROR',
        confidence: 0.92,
        source: 'ingestion',
      }),
    );

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.success).toBe(1);
    expect(metrics.failure).toBe(0);
    expect(metrics.skipped).toBe(0);
  });

  it('does not notify the owner when the classification is NON_ERROR', async () => {
    classifyMock.mockResolvedValue({
      label: 'NON_ERROR',
      isError: false,
      confidence: 0.97,
      modelName: 'log-classifier',
      modelVersion: '1.0.0',
      classifiedAt: new Date().toISOString(),
      latencyMs: 11,
    });

    await consumer.handle(validEvent, metadata);

    expect(mockErrorNotifications.notify).not.toHaveBeenCalled();
  });

  it('skips empty, whitespace, or (empty) messages without invoking classifier or repo', async () => {
    const emptyEvent = { ...validEvent, message: '   ' };
    await consumer.handle(emptyEvent, metadata);

    const placeholderEvent = { ...validEvent, message: '(empty)' };
    await consumer.handle(placeholderEvent, metadata);

    expect(classifyMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(2);
    expect(metrics.skipped).toBe(2);
    expect(metrics.success).toBe(0);
  });

  it('skips malformed or unsupported version payloads (validationFailure)', async () => {
    await consumer.handle(null, metadata);
    await consumer.handle({ ...validEvent, v: 2 }, metadata);
    await consumer.handle({ ...validEvent, eventId: '' }, metadata);

    expect(classifyMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();

    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(3);
    expect(metrics.validationFailure).toBe(3);
  });

  it('handles classifier failure gracefully (ADR-0001 log-and-skip)', async () => {
    classifyMock.mockRejectedValue(new Error('Connection refused'));

    await expect(consumer.handle(validEvent, metadata)).resolves.not.toThrow();

    expect(createMock).not.toHaveBeenCalled();
    expect(mockErrorNotifications.notify).not.toHaveBeenCalled();
    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.failure).toBe(1);
    expect(metrics.success).toBe(0);
    expect(loggerErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        reason: 'Connection refused',
      }),
      expect.stringContaining('Telemetry classification failed'),
    );
  });

  it('handles database failure gracefully (ADR-0001 log-and-skip)', async () => {
    createMock.mockRejectedValue(new Error('PostgreSQL connection terminated'));

    await expect(consumer.handle(validEvent, metadata)).resolves.not.toThrow();

    expect(mockErrorNotifications.notify).not.toHaveBeenCalled();
    const metrics = consumer.getMetrics();
    expect(metrics.consumed).toBe(1);
    expect(metrics.failure).toBe(1);
    expect(metrics.success).toBe(0);
    expect(loggerErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: 'evt-1',
        reason: 'PostgreSQL connection terminated',
      }),
      expect.stringContaining('Telemetry classification failed'),
    );
  });
});
