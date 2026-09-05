/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type { RefreshToken } from '../domain/refresh-token.entity';
import type { RefreshTokenRepository } from '../domain/refresh-token.repository.port';

interface RefreshTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
  last_used_at: string | null;
}

function mapRow(row: RefreshTokenRow): RefreshToken {
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash,
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    createdAt: new Date(row.created_at),
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null,
  };
}

@Injectable()
export class SupabaseRefreshTokenRepository implements RefreshTokenRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseRefreshTokenRepository.name);
  }

  async create(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<RefreshToken> {
    const { data: row, error } = await this.supabase
      .from('refresh_tokens')
      .insert({
        user_id: data.userId,
        token_hash: data.tokenHash,
        expires_at: data.expiresAt.toISOString(),
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message }, 'create refresh token failed');
      throw error;
    }

    return mapRow(row);
  }

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const { data, error } = await this.supabase
      .from('refresh_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findByHash failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findActiveByHash(tokenHash: string): Promise<RefreshToken | null> {
    const token = await this.findByHash(tokenHash);
    if (!token) return null;
    if (token.revokedAt) return null;
    if (token.expiresAt.getTime() < Date.now()) return null;
    return token;
  }

  async revokeByHash(tokenHash: string): Promise<void> {
    const { error } = await this.supabase
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('token_hash', tokenHash)
      .is('revoked_at', null);

    if (error) {
      this.logger.error({ err: error.message }, 'revokeByHash failed');
      throw error;
    }
  }

  async revokeById(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .is('revoked_at', null);

    if (error) {
      this.logger.error({ err: error.message }, 'revokeById failed');
      throw error;
    }
  }
}
