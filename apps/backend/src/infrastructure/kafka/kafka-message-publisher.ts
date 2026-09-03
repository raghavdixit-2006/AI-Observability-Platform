import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Producer } from 'kafkajs';
import {
  MessagePublisher,
  PublishRequest,
} from '../../messaging/message-publisher.port';
import { KAFKA_PRODUCER } from './kafka.constants';

/**
 * Kafka adapter behind the MessagePublisher port. This is infrastructure:
 * feature modules inject MESSAGE_PUBLISHER and never see KafkaJS types.
 */
@Injectable()
export class KafkaMessagePublisher implements MessagePublisher {
  constructor(
    @Inject(KAFKA_PRODUCER) private readonly producer: Producer,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(KafkaMessagePublisher.name);
  }

  async publish(request: PublishRequest): Promise<void> {
    await this.producer.send({
      topic: request.topic,
      messages: [
        {
          key: request.key,
          value: JSON.stringify(request.payload),
          headers: request.headers,
        },
      ],
    });

    this.logger.debug({ topic: request.topic }, 'Message published');
  }
}
