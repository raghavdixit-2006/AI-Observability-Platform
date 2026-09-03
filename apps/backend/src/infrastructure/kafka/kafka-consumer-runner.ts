import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';
import type {
  Consumer,
  EachMessagePayload,
  Kafka,
  KafkaMessage,
} from 'kafkajs';
import {
  DeliveryMetadata,
  MessageHandler,
  MessageSubscriber,
} from '../../messaging/message-consumer.port';
import type { KafkaConfig } from '../../config/kafka.configuration';
import { KAFKA_CONFIG_NAMESPACE } from '../../config/kafka.configuration';
import { KAFKA_CLIENT } from './kafka.constants';

/**
 * Runs application message handlers on Kafka consumers. Handlers register
 * through the MessageSubscriber port; this class owns consumer creation,
 * decoding and shutdown. No topics or handlers are registered yet — that
 * happens when the event contracts are finalized.
 */
@Injectable()
export class KafkaConsumerRunner
  implements MessageSubscriber, OnApplicationShutdown
{
  private readonly consumers: Consumer[] = [];

  constructor(
    @Inject(KAFKA_CLIENT) private readonly kafka: Kafka,
    private readonly configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(KafkaConsumerRunner.name);
  }

  async subscribe(handler: MessageHandler): Promise<void> {
    const config = this.configService.getOrThrow<KafkaConfig>(
      KAFKA_CONFIG_NAMESPACE,
    );
    const consumer = this.kafka.consumer({
      groupId: handler.groupId ?? config.groupId,
    });

    await consumer.connect();
    await consumer.subscribe({ topic: handler.topic, fromBeginning: false });
    await consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.processMessage(handler, payload);
      },
    });

    this.consumers.push(consumer);
    this.logger.info(
      { topic: handler.topic, groupId: handler.groupId ?? config.groupId },
      'Kafka consumer started',
    );
  }

  async onApplicationShutdown(): Promise<void> {
    for (const consumer of this.consumers) {
      await consumer.disconnect().catch((error: Error) => {
        // A failing disconnect must not mask other shutdown work.
        this.logger.warn(
          { reason: error.message },
          'Kafka consumer disconnect failed during shutdown',
        );
      });
    }
    this.consumers.length = 0;
  }

  private async processMessage(
    handler: MessageHandler,
    payload: EachMessagePayload,
  ): Promise<void> {
    const { topic, partition } = payload;
    const metadata: DeliveryMetadata = {
      topic,
      partition,
      offset: payload.message.offset,
    };

    const decoded = this.decodeMessage(payload.message);
    if (decoded === undefined) {
      return;
    }

    try {
      await handler.handle(decoded, metadata);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        { topic, partition, offset: metadata.offset, reason },
        'Message handler failed',
      );
    }
  }

  /**
   * Returns undefined for malformed payloads. Poison messages are logged and
   * skipped; dead-letter handling is a contracts-phase decision.
   */
  private decodeMessage(message: KafkaMessage): unknown {
    if (!message.value) {
      return undefined;
    }

    try {
      return JSON.parse(message.value.toString()) as unknown;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        {
          offset: message.offset,
          reason,
        },
        'Malformed message payload skipped',
      );
      return undefined;
    }
  }
}
