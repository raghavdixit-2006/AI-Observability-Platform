/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type { ApiKey, CreateApiKeyData } from '../domain/api-key.entity';
import type { ApiKeyRepository } from '../domain/api-key.repository.port';

interface ApiKeyRow {
  id: string;
  project_id: string;
  organization_id: string;
  prefix: string;
  key_hash: string;
  name: string;
  expires_at: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: ApiKeyRow): ApiKey {
  return {
    id: row.id,
    projectId: row.project_id,
    organizationId: row.organization_id,
    prefix: row.prefix,
    keyHash: row.key_hash,
    name: row.name,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable()
export class SupabaseApiKeyRepository implements ApiKeyRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseApiKeyRepository.name);
  }

  async create(data: CreateApiKeyData): Promise<ApiKey> {
    const { data: row, error } = await this.supabase
      .from('api_keys')
      .insert({
        project_id: data.projectId,
        organization_id: data.organizationId,
        prefix: data.prefix,
        key_hash: data.keyHash,
        name: data.name,
        expires_at: data.expiresAt ? data.expiresAt.toISOString() : null,
        created_by: data.createdBy,
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message }, 'create api key failed');
      throw error;
    }
    return mapRow(row);
  }

  async findByIdAndProject(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ApiKey | null> {
    const { data, error } = await this.supabase
      .from('api_keys')
      .select('*')
      .eq('id', id)
      .eq('project_id', projectId)
      .eq('organization_id', organizationId)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findByIdAndProject failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findByPrefix(prefix: string): Promise<ApiKey | null> {
    const { data, error } = await this.supabase
      .from('api_keys')
      .select('*')
      .eq('prefix', prefix)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findByPrefix failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async listByProject(
    projectId: string,
    organizationId: string,
  ): Promise<ApiKey[]> {
    const { data, error } = await this.supabase
      .from('api_keys')
      .select('*')
      .eq('project_id', projectId)
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false });

    if (error) {
      this.logger.error({ err: error.message }, 'listByProject failed');
      throw error;
    }
    return ((data ?? []) as ApiKeyRow[]).map(mapRow);
  }

  async revoke(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ApiKey | null> {
    const { data, error } = await this.supabase
      .from('api_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('project_id', projectId)
      .eq('organization_id', organizationId)
      .is('revoked_at', null)
      .select('*')
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'revoke api key failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async updateLastUsed(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      // Best-effort, do not throw — last_used is not critical
      this.logger.warn({ err: error.message, id }, 'updateLastUsed failed');
    }
  }
}
