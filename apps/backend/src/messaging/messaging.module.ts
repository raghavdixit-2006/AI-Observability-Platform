import { Module } from '@nestjs/common';
import { MESSAGE_PUBLISHER, MESSAGE_SUBSCRIBER } from './messaging.constants';
import { KafkaModule } from '../infrastructure/kafka/kafka.module';
import { KafkaMessagePublisher } from '../infrastructure/kafka/kafka-message-publisher';
import { KafkaConsumerRunner } from '../infrastructure/kafka/kafka-consumer-runner';

/**
 * The messaging boundary of the application. Feature modules import this
 * module and inject MESSAGE_PUBLISHER / MESSAGE_SUBSCRIBER; the underlying
 * broker implementation stays swappable behind those ports.
 */
@Module({
  imports: [KafkaModule],
  providers: [
    { provide: MESSAGE_PUBLISHER, useClass: KafkaMessagePublisher },
    { provide: MESSAGE_SUBSCRIBER, useClass: KafkaConsumerRunner },
  ],
  exports: [MESSAGE_PUBLISHER, MESSAGE_SUBSCRIBER],
})
export class MessagingModule {}
