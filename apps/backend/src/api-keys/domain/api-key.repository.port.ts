import type { ApiKey, CreateApiKeyData } from './api-key.entity';

export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');

export interface ApiKeyRepository {
  create(data: CreateApiKeyData): Promise<ApiKey>;
  findByIdAndProject(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ApiKey | null>;
  findByPrefix(prefix: string): Promise<ApiKey | null>;
  listByProject(projectId: string, organizationId: string): Promise<ApiKey[]>;
  revoke(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ApiKey | null>;
  updateLastUsed(id: string): Promise<void>;
}
