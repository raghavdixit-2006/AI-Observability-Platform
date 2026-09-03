import { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Admin, Kafka, Partitioners, Producer } from 'kafkajs';
import { KAFKA_ADMIN, KAFKA_CLIENT, KAFKA_PRODUCER } from './kafka.constants';
import type { KafkaConfig } from '../../config/kafka.configuration';
import { KAFKA_CONFIG_NAMESPACE } from '../../config/kafka.configuration';

/**
 * Bounded transport-level retry policy. This governs connection and request
 * retries inside KafkaJS only; business-level retry/dead-letter semantics
 * are deliberately out of scope until the event contracts are finalized.
 */
const CONNECTION_TIMEOUT_MS = 10_000;
const MAX_REQUEST_RETRIES = 5;
const RETRY_INITIAL_DELAY_MS = 300;
const RETRY_MAX_DELAY_MS = 5_000;

const boundedRetry = {
  retries: MAX_REQUEST_RETRIES,
  initialRetryTime: RETRY_INITIAL_DELAY_MS,
  maxRetryTime: RETRY_MAX_DELAY_MS,
};

/** Standalone factory so generic inference stays on the call site only. */
export function buildKafkaClient(config: KafkaConfig): Kafka {
  return new Kafka({
    clientId: config.clientId,
    brokers: config.brokers,
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    retry: boundedRetry,
  });
}

function buildKafkaProducer(client: Kafka): Producer {
  return client.producer({
    // Explicitly pinned: KafkaJS v2 changed the default partitioner and
    // warns unless the choice is made in code.
    createPartitioner: Partitioners.DefaultPartitioner,
    // Idempotence is intentionally off until delivery semantics (at-least /
    // exactly-once) are decided with the event contracts; enabling it while
    // capping retries would silently weaken its guarantees.
    idempotent: false,
    retry: boundedRetry,
  });
}

function buildKafkaAdmin(client: Kafka): Admin {
  return client.admin({ retry: boundedRetry });
}

export const kafkaClientProvider: FactoryProvider<Kafka> = {
  provide: KAFKA_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): Kafka => {
    const config = configService.getOrThrow<KafkaConfig>(
      KAFKA_CONFIG_NAMESPACE,
    );

    return buildKafkaClient(config);
  },
};

export const kafkaProducerProvider: FactoryProvider<Producer> = {
  provide: KAFKA_PRODUCER,
  inject: [KAFKA_CLIENT],
  useFactory: (client: Kafka): Producer => buildKafkaProducer(client),
};

export const kafkaAdminProvider: FactoryProvider<Admin> = {
  provide: KAFKA_ADMIN,
  inject: [KAFKA_CLIENT],
  useFactory: (client: Kafka): Admin => buildKafkaAdmin(client),
};
