import { randomBytes, createHmac, timingSafeEqual } from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AUTH_CONFIG_NAMESPACE,
  type AuthConfig,
} from '../../config/auth.configuration';

export interface GeneratedApiKey {
  rawKey: string;
  prefix: string;
  keyHash: string;
}

@Injectable()
export class ApiKeyGenerator {
  private readonly pepper: string;
  private readonly env: string;

  constructor(configService: ConfigService) {
    const authConfig = configService.getOrThrow<AuthConfig>(
      AUTH_CONFIG_NAMESPACE,
    );
    this.pepper = authConfig.apiKeyPepper;
    // Use NODE_ENV to derive ak_live_* vs ak_test_*, but fallback to 'live' for production safety
    const nodeEnv = process.env.NODE_ENV;
    this.env = nodeEnv === 'test' ? 'test' : 'live';
  }

  /**
   * Generates a new API key: ak_<env>_<8 hex prefix>_<43 char base64url secret>
   * Returns rawKey (shown once), prefix (lookup), keyHash (HMAC stored)
   */
  generate(): GeneratedApiKey {
    const prefix = randomBytes(4).toString('hex'); // 8 hex chars
    const secret = randomBytes(32).toString('base64url'); // 43 chars, 256-bit
    const rawKey = `ak_${this.env}_${prefix}_${secret}`;
    const keyHash = this.hashSecret(secret);
    return { rawKey, prefix, keyHash };
  }

  hashSecret(secret: string): string {
    return createHmac('sha256', this.pepper).update(secret).digest('hex');
  }

  /**
   * Extracts prefix and secret from rawKey, then verifies HMAC
   * Format: ak_<env>_<prefix>_<secret> where secret is base64url (may contain '_' )
   */
  verify(rawKey: string, expectedHash: string): boolean {
    const secret = this.extractSecret(rawKey);
    if (!secret) return false;
    const computed = this.hashSecret(secret);
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  extractPrefix(rawKey: string): string | null {
    const parts = rawKey.split('_');
    if (parts.length < 4 || parts[0] !== 'ak') return null;
    // parts[1] is env (live/test), parts[2] is prefix, rest is secret
    const prefix = parts[2];
    if (!prefix || !/^[a-f0-9]{8}$/.test(prefix)) return null;
    return prefix;
  }

  extractSecret(rawKey: string): string | null {
    const parts = rawKey.split('_');
    if (parts.length < 4 || parts[0] !== 'ak') return null;
    const prefix = parts[2];
    if (!prefix || !/^[a-f0-9]{8}$/.test(prefix)) return null;
    const secret = parts.slice(3).join('_');
    if (!secret) return null;
    return secret;
  }
}
