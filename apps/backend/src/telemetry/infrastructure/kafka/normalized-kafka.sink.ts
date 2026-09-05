import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { MESSAGE_PUBLISHER } from '../../../messaging/messaging.constants';
import type { MessagePublisher } from '../../../messaging/message-publisher.port';
import type { NormalizedTelemetryEvent } from '../../domain/normalized-telemetry.event';
import { TELEMETRY_NORMALIZED_TOPIC } from '../../domain/normalized-telemetry.event';
import type { NormalizedSink } from '../../domain/sink.port';

@Injectable()
export class NormalizedKafkaSink implements NormalizedSink {
  constructor(
    @Inject(MESSAGE_PUBLISHER)
    private readonly publisher: MessagePublisher,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(NormalizedKafkaSink.name);
  }

  async emit(event: NormalizedTelemetryEvent): Promise<void> {
    await this.publisher.publish({
      topic: TELEMETRY_NORMALIZED_TOPIC,
      key: event.projectId,
      payload: event as unknown as Record<string, unknown>,
    });
    this.logger.debug(
      {
        eventId: event.eventId,
        projectId: event.projectId,
        topic: TELEMETRY_NORMALIZED_TOPIC,
      },
      'Normalized event published',
    );
  }
}
