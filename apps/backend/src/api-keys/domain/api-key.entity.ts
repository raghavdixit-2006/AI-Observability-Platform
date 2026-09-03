export interface ApiKey {
  id: string;
  projectId: string;
  organizationId: string;
  prefix: string;
  keyHash: string;
  name: string;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateApiKeyData {
  projectId: string;
  organizationId: string;
  prefix: string;
  keyHash: string;
  name: string;
  expiresAt?: Date | null;
  createdBy: string;
}

export interface ApiKeyWithRaw extends ApiKey {
  /** Raw key shown ONCE — never persisted */
  rawKey: string;
}
