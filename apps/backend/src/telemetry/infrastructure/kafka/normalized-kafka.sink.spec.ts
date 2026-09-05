import { NormalizedKafkaSink } from './normalized-kafka.sink';
import { TELEMETRY_NORMALIZED_TOPIC } from '../../domain/normalized-telemetry.event';

describe('NormalizedKafkaSink', () => {
  it('publishes to telemetry.normalized with projectId as key', async () => {
    const publisher = { publish: jest.fn().mockResolvedValue(undefined) };
    const logger = {
      debug: jest.fn(),
      setContext: jest.fn(),
    } as unknown as PinoLogger;
    const sink = new NormalizedKafkaSink(publisher, logger);

    const event = {
      eventId: 'e1',
      ingestionId: 'i1',
      organizationId: 'org-1',
      projectId: 'proj-123',
      timestamp: new Date().toISOString(),
      ingestedAt: new Date().toISOString(),
      normalizedAt: new Date().toISOString(),
      source: { service: 'api', collector: 'api' },
      level: 'info' as const,
      message: 'hello',
      v: 1 as const,
    };

    await sink.emit(event);

    expect(publisher.publish).toHaveBeenCalledWith({
      topic: TELEMETRY_NORMALIZED_TOPIC,
      key: 'proj-123',
      payload: event,
    });
  });
});

// Minimal type for logger mock
import type { PinoLogger } from 'nestjs-pino';
