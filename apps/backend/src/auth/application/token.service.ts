/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { createHmac, randomBytes } from 'crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { v4 as uuidv4 } from 'uuid';
import {
  AUTH_CONFIG_NAMESPACE,
  type AuthConfig,
} from '../../config/auth.configuration';
import type { AccessTokenPayload } from '../domain/token.types';

@Injectable()
export class TokenService {
  private readonly authConfig: AuthConfig;

  constructor(
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.authConfig = configService.getOrThrow<AuthConfig>(
      AUTH_CONFIG_NAMESPACE,
    );
  }

  /**
   * Issues a short-lived access JWT with kid rotation.
   * Header contains `kid`, payload contains `kid` as well for convenience.
   */
  signAccessToken(payload: {
    userId: string;
    email: string;
    tokenVersion: number;
  }): { token: string; jti: string; kid: string } {
    const kid = this.authConfig.jwtAccessActiveKid;
    const secret = this.authConfig.jwtAccessSecrets.get(kid);
    if (!secret) {
      throw new Error(
        `JWT active kid "${kid}" has no secret configured. Check JWT_ACCESS_SECRET env.`,
      );
    }

    const jti = uuidv4();

    const tokenPayload: AccessTokenPayload = {
      sub: payload.userId,
      email: payload.email,
      jti,
      kid,
      tv: payload.tokenVersion,
    };

    const token = this.jwtService.sign(tokenPayload, {
      secret,
      header: { kid, alg: 'HS256', typ: 'JWT' },
      expiresIn: this.authConfig.jwtAccessTtlSeconds,
    });

    return { token, jti, kid };
  }

  /**
   * Verifies an access JWT using the `kid` from header to lookup the correct secret.
   * Throws UnauthorizedException on any failure (never leaks which secret failed).
   * Also supports tokens without kid for backwards compat (uses active secret).
   */
  verifyAccessToken(token: string): AccessTokenPayload {
    // Decode header without verification to extract kid
    let kid: string | undefined;
    try {
      const decoded = this.jwtService.decode(token, {
        complete: true,
      });
      kid = decoded?.header?.kid;
    } catch {
      // fall through to verification which will throw
    }

    // If no kid, fallback to active kid (for tokens issued before kid was introduced)
    const effectiveKid = kid ?? this.authConfig.jwtAccessActiveKid;
    const secret = this.authConfig.jwtAccessSecrets.get(effectiveKid);

    if (!secret) {
      throw new UnauthorizedException('Invalid token');
    }

    try {
      const payload = this.jwtService.verify<AccessTokenPayload>(token, {
        secret,
        algorithms: ['HS256'],
      });

      // Ensure kid in payload matches header kid when present (defense)
      if (payload.kid && payload.kid !== effectiveKid) {
        throw new UnauthorizedException('Invalid token');
      }

      // Normalize kid to effectiveKid for callers that rely on it
      if (!payload.kid) {
        payload.kid = effectiveKid;
      }

      return payload;
    } catch (error) {
      // Do not leak verification details (e.g., which secret failed, expiration reason)
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  /**
   * Generates a cryptographically random 256-bit opaque refresh token.
   * Raw value is returned once; caller must HMAC-hash it before storing.
   */
  generateRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /**
   * HMAC-SHA256 for high-entropy refresh tokens (not bcrypt).
   * Uses JWT_REFRESH_PEPPER as pepper.
   */
  hashRefreshToken(token: string): string {
    return createHmac('sha256', this.authConfig.jwtRefreshPepper)
      .update(token)
      .digest('hex');
  }

  refreshTokenExpiresAt(): Date {
    return new Date(Date.now() + this.authConfig.jwtRefreshTtlSeconds * 1000);
  }
}
