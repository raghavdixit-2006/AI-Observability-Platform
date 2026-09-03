import { Inject, Injectable } from '@nestjs/common';
import {
  HealthIndicatorService,
  type HealthIndicatorResult,
} from '@nestjs/terminus';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';

/**
 * Reports Redis reachability for readiness checks. A successful PING proves
 * the server accepts commands, not just that the TCP port is open.
 */
@Injectable()
export class RedisHealthIndicator {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async pingCheck(key = 'redis'): Promise<HealthIndicatorResult> {
    try {
      const reply = await this.redis.ping();
      if (reply !== 'PONG') {
        return this.healthIndicatorService
          .check(key)
          .down({ reason: `Unexpected PING reply: ${String(reply)}` });
      }
      return this.healthIndicatorService.check(key).up();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return this.healthIndicatorService.check(key).down({ reason });
    }
  }
}
