import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import {
  kafkaAdminProvider,
  kafkaClientProvider,
  kafkaProducerProvider,
} from './kafka.providers';
import { KafkaConnectionService } from './kafka-connection.service';
import { KafkaHealthIndicator } from './kafka.health-indicator';

/**
 * Internal Kafka infrastructure module. Application modules must import the
 * MessagingModule instead; this module exists only to satisfy its adapters
 * and the readiness checks.
 */
@Module({
  imports: [TerminusModule],
  providers: [
    kafkaClientProvider,
    kafkaProducerProvider,
    kafkaAdminProvider,
    KafkaConnectionService,
    KafkaHealthIndicator,
  ],
  exports: [
    kafkaProducerProvider,
    kafkaAdminProvider,
    kafkaClientProvider,
    KafkaHealthIndicator,
  ],
})
export class KafkaModule {}
