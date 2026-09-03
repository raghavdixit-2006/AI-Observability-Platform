/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TokenService } from './token.service';

describe('TokenService', () => {
  const createConfigService = (
    overrides: {
      activeKid?: string;
      secrets?: Map<string, string>;
      pepper?: string;
    } = {},
  ): ConfigService =>
    ({
      getOrThrow: (key: string) => {
        if (key === 'auth') {
          return {
            jwtAccessSecrets:
              overrides.secrets ??
              new Map([
                ['v1', 'test-jwt-access-secret-32-chars-long-1234567890'],
                ['v0', 'previous-secret-32-chars-long-1234567890'],
              ]),
            jwtAccessActiveKid: overrides.activeKid ?? 'v1',
            jwtRefreshPepper:
              overrides.pepper ??
              'test-jwt-refresh-pepper-32-chars-long-123456',
            jwtAccessTtlSeconds: 900,
            jwtRefreshTtlSeconds: 604800,
            bcryptRounds: 12,
          };
        }
        throw new Error(`unexpected key ${key}`);
      },
    }) as unknown as ConfigService;

  const createService = (
    overrides?: Parameters<typeof createConfigService>[0],
  ) => {
    const jwtService = new JwtService({});
    const configService = createConfigService(overrides);
    return new TokenService(jwtService, configService);
  };

  it('signs an access token with kid and verifies with correct secret', () => {
    const service = createService();
    const { token } = service.signAccessToken({
      userId: 'user-123',
      email: 'test@example.com',
      tokenVersion: 0,
    });

    const payload = service.verifyAccessToken(token);
    expect(payload.sub).toBe('user-123');
    expect(payload.email).toBe('test@example.com');
    expect(payload.kid).toBe('v1');
    expect(payload.tv).toBe(0);
    expect(payload.jti).toBeDefined();
  });

  it('includes kid in header and payload', () => {
    const service = createService({ activeKid: 'v1' });
    const { token, kid } = service.signAccessToken({
      userId: 'u1',
      email: 'a@b.com',
      tokenVersion: 1,
    });
    expect(kid).toBe('v1');

    const jwtService = new JwtService({});
    const decoded = jwtService.decode(token, { complete: true });
    expect(decoded.header.kid).toBe('v1');
    expect(decoded.payload.kid).toBe('v1');
  });

  it('verifies token signed with rotated kid via previous secret', () => {
    const secrets = new Map([
      ['v1', 'test-jwt-access-secret-32-chars-long-1234567890'],
      ['v2', 'second-secret-32-chars-long-1234567890abcd'],
    ]);
    const serviceV1 = createService({ activeKid: 'v1', secrets });
    const { token: tokenV1 } = serviceV1.signAccessToken({
      userId: 'u1',
      email: 'a@b.com',
      tokenVersion: 0,
    });

    // Now active is v2, but v1 token should still verify via previous secret
    const serviceV2 = createService({ activeKid: 'v2', secrets });
    const payload = serviceV2.verifyAccessToken(tokenV1);
    expect(payload.sub).toBe('u1');
    expect(payload.kid).toBe('v1');
  });

  it('rejects token with unknown kid', () => {
    const service = createService();
    const jwtService = new JwtService({});
    // Sign with unknown kid that is not in map
    const fakeToken = jwtService.sign(
      { sub: 'u1', email: 'a@b.com', jti: 'test', kid: 'unknown', tv: 0 },
      {
        secret: 'unknown-secret-32-chars-long-1234567890abcd',
        header: { kid: 'unknown' },
      },
    );

    expect(() => service.verifyAccessToken(fakeToken)).toThrow('Invalid token');
  });

  it('rejects tampered token', () => {
    const service = createService();
    const { token } = service.signAccessToken({
      userId: 'u1',
      email: 'a@b.com',
      tokenVersion: 0,
    });

    const tampered = token.slice(0, -2) + 'ab';
    expect(() => service.verifyAccessToken(tampered)).toThrow();
  });

  it('generates high-entropy refresh tokens and hashes with HMAC', () => {
    const service = createService();
    const token1 = service.generateRefreshToken();
    const token2 = service.generateRefreshToken();

    expect(token1).not.toBe(token2);
    // base64url 32 bytes ~ 43 chars
    expect(token1.length).toBeGreaterThan(40);

    const hash1 = service.hashRefreshToken(token1);
    const hash2 = service.hashRefreshToken(token1);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(token1);
    expect(hash1.length).toBe(64); // hex sha256
  });

  it('uses different pepper produces different hash', () => {
    const s1 = createService({
      pepper: 'pepper-one-32-chars-long-123456789012',
    });
    const s2 = createService({
      pepper: 'pepper-two-32-chars-long-123456789012',
    });
    const token = 'test-token-value';
    expect(s1.hashRefreshToken(token)).not.toBe(s2.hashRefreshToken(token));
  });
});
