import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { redisClientProvider } from './redis.providers';
import { RedisConnectionService } from './redis-connection.service';
import { RedisHealthIndicator } from './redis.health-indicator';

/**
 * Infrastructure module owning the Redis connection. Consumers import this
 * module and inject REDIS_CLIENT. The readiness check uses the same client.
 */
@Module({
  imports: [TerminusModule],
  providers: [
    redisClientProvider,
    RedisConnectionService,
    RedisHealthIndicator,
  ],
  exports: [redisClientProvider, RedisHealthIndicator],
})
export class RedisModule {}
