import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { RedisModule } from '../infrastructure/redis/redis.module';
import { KafkaModule } from '../infrastructure/kafka/kafka.module';

/**
 * Application and infrastructure health checks. Liveness is process-only;
 * readiness gates on PostgreSQL, Redis, Kafka and memory ceilings.
 */
@Module({
  imports: [TerminusModule, DatabaseModule, RedisModule, KafkaModule],
  controllers: [HealthController],
})
export class HealthModule {}
