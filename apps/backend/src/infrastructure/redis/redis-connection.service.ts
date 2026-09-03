import {
  Inject,
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.constants';

// Boot fails fast when Redis is unreachable, but runtime reconnection stays
// enabled forever (bounded backoff) so a restored dependency is picked up
// without restarting the process.
const BOOT_CONNECT_TIMEOUT_MS = 8_000;

/**
 * Owns the Redis connection lifecycle: opens the connection during bootstrap,
 * verifies reachability with a PING, and closes it cleanly on shutdown.
 * Contains no business logic.
 */
@Injectable()
export class RedisConnectionService
  implements OnModuleInit, OnApplicationShutdown
{
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(RedisConnectionService.name);
    // Runtime connection drops surface as 'error' events; without a
    // listener ioredis would escalate them into an uncaught exception.
    this.redis.on('error', (error: Error) => {
      logger.error(
        { host: this.safeHost(), reason: error.message },
        'Redis error',
      );
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.connectWithinBootBudget();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error({ host: this.safeHost() }, 'Redis connection failed');
      // Stop background reconnection attempts before failing the boot;
      // otherwise they keep the process alive after the fatal error.
      // disconnect() is synchronous fire-and-forget.
      this.redis.disconnect();
      throw new Error(
        `Could not connect to Redis at ${this.safeHost()}: ${reason}`,
      );
    }

    // Basic connectivity test: a successful TCP handshake alone does not
    // prove the server accepts commands (auth, ACLs, memory limits).
    const reply = await this.redis.ping();
    if (reply !== 'PONG') {
      throw new Error(`Unexpected Redis PING reply: ${String(reply)}`);
    }

    this.logger.info('Connected to Redis');
  }

  async onApplicationShutdown(): Promise<void> {
    // quit() drains pending commands before closing; fall back to a hard
    // disconnect when the connection is already broken and quit would hang.
    await this.redis.quit().catch(() => this.redis.disconnect());
  }

  /**
   * The client reconnects indefinitely with bounded backoff; that is correct
   * at runtime but would hang an unreachable boot. A startup budget turns an
   * unavailable dependency into a fast, explicit failure instead.
   */
  private connectWithinBootBudget(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const budget = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new Error(`no response within ${BOOT_CONNECT_TIMEOUT_MS}ms`)),
        BOOT_CONNECT_TIMEOUT_MS,
      );
      timer.unref();
    });

    return Promise.race([this.redis.connect(), budget]);
  }

  private safeHost(): string {
    const url = this.redis.options?.host ?? 'unknown';
    return url;
  }
}
