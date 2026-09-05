import { registerAs } from '@nestjs/config';

export const KAFKA_CONFIG_NAMESPACE = 'kafka';

export interface KafkaConfig {
  /** Comma-separated broker list, e.g. localhost:29092,kafka:9092 */
  brokers: string[];
  clientId: string;
  /** Default consumer group used by application consumers. */
  groupId: string;
}

function parseBrokers(rawBrokers: string | undefined): string[] {
  return (rawBrokers ?? '')
    .split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
}

export default registerAs(KAFKA_CONFIG_NAMESPACE, (): KafkaConfig => ({
  brokers: parseBrokers(process.env.KAFKA_BROKERS),
  clientId: process.env.KAFKA_CLIENT_ID ?? 'ai-observability-backend',
  groupId: process.env.KAFKA_GROUP_ID ?? 'ai-observability-backend',
}));
