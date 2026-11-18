/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateOrganizationData,
  Organization,
  UpdateOrganizationData,
} from '../domain/organization.entity';
import type { OrganizationRepository } from '../domain/organization.repository.port';

interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapRow(row: OrganizationRow): Organization {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
  };
}

@Injectable()
export class SupabaseOrganizationRepository implements OrganizationRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseOrganizationRepository.name);
  }

  async create(data: CreateOrganizationData): Promise<Organization> {
    const { data: row, error } = await this.supabase
      .from('organizations')
      .insert({ name: data.name, slug: data.slug })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message }, 'create organization failed');
      throw error;
    }

    return mapRow(row);
  }

  async findById(id: string): Promise<Organization | null> {
    const { data, error } = await this.supabase
      .from('organizations')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findById failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const { data, error } = await this.supabase
      .from('organizations')
      .select('*')
      .eq('slug', slug)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findBySlug failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findByIds(ids: string[]): Promise<Organization[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('organizations')
      .select('*')
      .in('id', ids)
      .is('deleted_at', null);

    if (error) {
      this.logger.error({ err: error.message }, 'findByIds failed');
      throw error;
    }
    return ((data ?? []) as OrganizationRow[]).map(mapRow);
  }

  async update(
    id: string,
    data: UpdateOrganizationData,
  ): Promise<Organization | null> {
    const payload: Record<string, unknown> = {};
    if (data.name !== undefined) payload.name = data.name;
    if (data.slug !== undefined) payload.slug = data.slug;
    if (Object.keys(payload).length === 0) return this.findById(id);

    const { data: row, error } = await this.supabase
      .from('organizations')
      .update(payload)
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      // Supabase returns error code PGRST116 when single() finds no row; treat as not found
      if (error.code === 'PGRST116' || error.message.includes('0 rows')) {
        return null;
      }
      this.logger.error({ err: error.message }, 'update organization failed');
      throw error;
    }

    return mapRow(row);
  }

  async softDelete(id: string): Promise<Organization | null> {
    const now = new Date().toISOString();

    const { data: row, error } = await this.supabase
      .from('organizations')
      .update({ deleted_at: now })
      .eq('id', id)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      if (error.code === 'PGRST116' || error.message.includes('0 rows')) {
        return null;
      }
      this.logger.error({ err: error.message }, 'softDelete organization failed');
      throw error;
    }

    // Also cascade soft-delete to active projects in this organization
    try {
      await this.supabase
        .from('projects')
        .update({ deleted_at: now })
        .eq('organization_id', id)
        .is('deleted_at', null);
    } catch (projErr) {
      this.logger.warn(
        { err: (projErr as Error).message, organizationId: id },
        'cascade soft-delete to projects had an error',
      );
    }

    return mapRow(row);
  }
}
