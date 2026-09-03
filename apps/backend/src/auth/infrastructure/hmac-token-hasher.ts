import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_CONFIG_NAMESPACE } from '../../config/auth.configuration';
import type { AuthConfig } from '../../config/auth.configuration';

@Injectable()
export class HmacTokenHasher {
  private readonly pepper: string;

  constructor(configService: ConfigService) {
    const config = configService.getOrThrow<AuthConfig>(AUTH_CONFIG_NAMESPACE);
    this.pepper = config.jwtRefreshPepper;
  }

  hash(token: string): string {
    return createHmac('sha256', this.pepper).update(token).digest('hex');
  }

  /**
   * Constant-time comparison to prevent timing oracle.
   * Returns false if lengths differ (cannot use timingSafeEqual then).
   */
  equals(token: string, expectedHash: string): boolean {
    const computed = this.hash(token);
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
