import { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';
import type { RedisConfig } from '../../config/redis.configuration';
import { REDIS_CONFIG_NAMESPACE } from '../../config/redis.configuration';

// Runtime reconnection stays enabled indefinitely (bounded backoff) so a
// restored dependency is picked up without restarting the process; boot-time
// unavailability is handled by an explicit startup budget in the lifecycle
// service instead of disabling retries.
const RECONNECT_BACKOFF_BASE_MS = 500;
const RECONNECT_BACKOFF_MAX_MS = 5_000;

/**
 * Builds the Redis client. Connection is opened explicitly by the lifecycle
 * service during application bootstrap, not inside the factory.
 */
export function buildRedisClient(config: RedisConfig): Redis {
  return new Redis(config.url, {
    lazyConnect: true,
    // Commands issued while disconnected reject immediately instead of being
    // queued indefinitely; callers decide their own retry semantics.
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt: number) =>
      Math.min(attempt * RECONNECT_BACKOFF_BASE_MS, RECONNECT_BACKOFF_MAX_MS),
  });
}

/**
 * Builds the server-side Redis client from validated configuration.
 */
export const redisClientProvider: FactoryProvider<Redis> = {
  provide: REDIS_CLIENT,
  inject: [ConfigService],
  useFactory: (configService: ConfigService): Redis => {
    const config = configService.getOrThrow<RedisConfig>(
      REDIS_CONFIG_NAMESPACE,
    );

    return buildRedisClient(config);
  },
};
