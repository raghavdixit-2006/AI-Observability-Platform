import { registerAs } from '@nestjs/config';

export const REDIS_CONFIG_NAMESPACE = 'redis';

export interface RedisConfig {
  /**
   * Connection URI. `redis://` for plaintext, `rediss://` for TLS
   * (e.g. Upstash / Redis Cloud). Credentials belong in the URI only.
   */
  url: string;
}

export default registerAs(REDIS_CONFIG_NAMESPACE, (): RedisConfig => ({
  url: process.env.REDIS_URL ?? '',
}));
