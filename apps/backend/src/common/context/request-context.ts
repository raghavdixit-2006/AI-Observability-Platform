/**
 * Minimal per-request identity/context — never a dumping ground.
 * Allowed: principal type, ids, kid/jti, requestId, ip, role.
 * Forbidden: entities, permissions arrays, raw secrets, DB handles, logger.
 * See docs/PHASE3-IDENTITY-ARCHITECTURE.md §7.1 (reviewer §7).
 */
export interface JwtAuthContext {
  type: 'jwt';
  userId: string;
  email: string;
  jti: string;
  kid: string;
  tokenVersion: number;
}

export interface ApiKeyAuthContext {
  type: 'apiKey';
  apiKeyId: string;
  projectId: string;
  organizationId: string;
  scopes: string[];
}

export type AuthKind = JwtAuthContext | ApiKeyAuthContext;

export interface RequestContext {
  requestId: string;
  ip: string;
  auth: AuthKind;
  // Tenant fields (populated progressively by guards). Phase 3.1 only needs auth; org/project added in 3.2+.
  organizationId?: string;
  projectId?: string;
  membershipRole?: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
}
