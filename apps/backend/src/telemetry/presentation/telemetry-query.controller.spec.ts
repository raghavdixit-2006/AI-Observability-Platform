import { PinoLogger } from 'nestjs-pino';
import type { ErrorNotificationService } from '../../notifications/application/error-notification.service';
import type { ErrorDetectedEvent } from '../../notifications/domain/error-detected.event';
import type { LogPredictionService } from '../application/log-prediction.service';
import type { TelemetryQueryService } from '../application/telemetry-query.service';
import { TelemetryQueryController } from './telemetry-query.controller';

const orgId = '0f8fad5b-d9cb-469f-a165-70867728950e';
const projectId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('TelemetryQueryController', () => {
  let queryService: { query: jest.Mock };
  let predictionService: { predict: jest.Mock };
  let errorNotificationService: { notify: jest.Mock };
  let logger: {
    setContext: jest.Mock;
    info: jest.Mock;
    debug: jest.Mock;
    error: jest.Mock;
    warn: jest.Mock;
  };
  let controller: TelemetryQueryController;

  beforeEach(() => {
    jest.clearAllMocks();

    queryService = { query: jest.fn() };
    predictionService = { predict: jest.fn() };
    errorNotificationService = {
      notify: jest.fn().mockResolvedValue(undefined),
    };
    logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
    };

    controller = new TelemetryQueryController(
      queryService as unknown as TelemetryQueryService,
      predictionService as unknown as LogPredictionService,
      errorNotificationService as unknown as ErrorNotificationService,
      logger as unknown as PinoLogger,
    );
  });

  it('delegates log queries to the query service', async () => {
    const query = {
      from: '2026-11-24T00:00:00.000Z',
      to: '2026-11-24T23:59:59.999Z',
      level: 'error',
      service: 'payment-service',
      traceId: 'trace-1',
      spanId: 'span-1',
      search: 'timeout',
      cursor: 'cursor-1',
      limit: 25,
    };
    queryService.query.mockResolvedValue({ items: [], nextCursor: null });

    const result = await controller.query(orgId, projectId, query);

    expect(queryService.query).toHaveBeenCalledWith(orgId, projectId, query);
    expect(result).toEqual({ items: [], nextCursor: null });
  });

  it('notifies the owner when a manual prediction is an ERROR', async () => {
    const prediction = {
      classification: 'ERROR' as const,
      isError: true,
      confidence: 0.92,
    };
    predictionService.predict.mockResolvedValue(prediction);

    const result = await controller.predict(orgId, projectId, {
      message: 'Payment gateway timeout',
    });

    expect(result).toEqual(prediction);
    expect(errorNotificationService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: orgId,
        projectId,
        service: 'manual-prediction',
        level: 'error',
        message: 'Payment gateway timeout',
        classification: 'ERROR',
        confidence: 0.92,
        source: 'manual',
      }),
    );
    const [notifiedEvent] = errorNotificationService.notify.mock.calls[0] as [
      ErrorDetectedEvent,
    ];
    expect(notifiedEvent.detectedAt).toEqual(expect.any(String));
  });

  it('does not notify when a manual prediction is a NON_ERROR', async () => {
    predictionService.predict.mockResolvedValue({
      classification: 'NON_ERROR',
      isError: false,
      confidence: 0.97,
    });

    await controller.predict(orgId, projectId, { message: 'Health check ok' });

    expect(errorNotificationService.notify).not.toHaveBeenCalled();
  });

  it('returns the prediction even if alert delivery fails', async () => {
    const prediction = {
      classification: 'ERROR' as const,
      isError: true,
      confidence: 0.92,
    };
    predictionService.predict.mockResolvedValue(prediction);
    errorNotificationService.notify.mockRejectedValue(
      new Error('SMTP connection refused'),
    );

    await expect(
      controller.predict(orgId, projectId, {
        message: 'Payment gateway timeout',
      }),
    ).resolves.toEqual(prediction);

    // The controller attaches the catch handler synchronously; flush the
    // microtask queue so the rejection is observed.
    await new Promise((resolve) => setImmediate(resolve));

    expect(logger.error).toHaveBeenCalledWith(
      {
        organizationId: orgId,
        projectId,
        reason: 'SMTP connection refused',
      },
      'Error alert notification failed',
    );
  });
});
