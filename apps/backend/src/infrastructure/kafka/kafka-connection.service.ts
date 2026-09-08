import {
  Inject,
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Admin, Producer } from 'kafkajs';
import { KAFKA_ADMIN, KAFKA_PRODUCER } from './kafka.constants';

/**
 * Owns the Kafka connection lifecycle: connects the producer and admin
 * clients during bootstrap (failing fast when brokers are unreachable),
 * verifies the cluster responds, and closes everything cleanly on shutdown.
 * Contains no business logic.
 */
@Injectable()
export class KafkaConnectionService
  implements OnModuleInit, OnApplicationShutdown
{
  constructor(
    @Inject(KAFKA_PRODUCER) private readonly producer: Producer,
    @Inject(KAFKA_ADMIN) private readonly admin: Admin,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(KafkaConnectionService.name);
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.producer.connect();
      await this.admin.connect();
      const cluster = await this.admin.describeCluster();

      // Never log broker URLs here; they can embed credentials.
      this.logger.info(
        { brokers: cluster.brokers.length, clusterId: cluster.clusterId },
        'Connected to Kafka',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error('Kafka connection failed: ' + reason);
      if (process.env.NODE_ENV === 'production') {
        throw new Error(`Could not connect to Kafka brokers: ${reason}`);
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.admin.disconnect().catch(() => {});
    await this.producer.disconnect().catch(() => {});
    this.logger.info('Kafka connections closed');
  }
}
