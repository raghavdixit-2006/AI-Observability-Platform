import { registerAs } from '@nestjs/config';

export const AUTH_CONFIG_NAMESPACE = 'auth';

export interface AuthConfig {
  jwtAccessSecrets: Map<string, string>;
  jwtAccessActiveKid: string;
  jwtRefreshPepper: string;
  apiKeyPepper: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshTtlSeconds: number;
  bcryptRounds: number;
}

/**
 * Builds a versioned map of JWT access secrets keyed by `kid`.
 * Rotation: add new kid+secret, set active kid, keep previous until expiry.
 */
function buildJwtSecrets(): Map<string, string> {
  const activeKid = process.env.JWT_ACCESS_ACTIVE_KID ?? 'v1';
  const activeSecret = process.env.JWT_ACCESS_SECRET ?? '';
  const map = new Map<string, string>();

  if (activeSecret) {
    map.set(activeKid, activeSecret);
  }

  const prevSecret = process.env.JWT_ACCESS_SECRET_PREVIOUS;
  const prevKid = process.env.JWT_ACCESS_SECRET_PREVIOUS_KID ?? 'v0';
  if (prevSecret) {
    map.set(prevKid, prevSecret);
  }

  return map;
}

export default registerAs(AUTH_CONFIG_NAMESPACE, (): AuthConfig => ({
  jwtAccessSecrets: buildJwtSecrets(),
  jwtAccessActiveKid: process.env.JWT_ACCESS_ACTIVE_KID ?? 'v1',
  jwtRefreshPepper: process.env.JWT_REFRESH_PEPPER ?? '',
  apiKeyPepper: process.env.API_KEY_PEPPER ?? '',
  // 15 minutes for access, 7 days for refresh — fixed per architecture (reviewer §3).
  jwtAccessTtlSeconds: 15 * 60,
  jwtRefreshTtlSeconds: 7 * 24 * 60 * 60,
  bcryptRounds: 12,
}));
