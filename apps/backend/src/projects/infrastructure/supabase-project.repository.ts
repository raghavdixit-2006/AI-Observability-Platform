/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateProjectData,
  Project,
  UpdateProjectData,
} from '../domain/project.entity';
import type { ProjectRepository } from '../domain/project.repository.port';
import type { ProjectStatus } from '../domain/project-status';

interface ProjectRow {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapRow(row: ProjectRow): Project {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status as ProjectStatus,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
  };
}

@Injectable()
export class SupabaseProjectRepository implements ProjectRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseProjectRepository.name);
  }

  async create(data: CreateProjectData): Promise<Project> {
    const { data: row, error } = await this.supabase
      .from('projects')
      .insert({
        organization_id: data.organizationId,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        status: data.status ?? 'active',
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message }, 'create project failed');
      throw error;
    }

    return mapRow(row);
  }

  async findByIdAndOrganization(
    id: string,
    organizationId: string,
  ): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .select('*')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      this.logger.error(
        { err: error.message },
        'findByIdAndOrganization failed',
      );
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findBySlugAndOrganization(
    slug: string,
    organizationId: string,
  ): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .select('*')
      .eq('slug', slug)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      this.logger.error(
        { err: error.message },
        'findBySlugAndOrganization failed',
      );
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async listByOrganization(organizationId: string): Promise<Project[]> {
    const { data, error } = await this.supabase
      .from('projects')
      .select('*')
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true });

    if (error) {
      this.logger.error({ err: error.message }, 'listByOrganization failed');
      throw error;
    }
    return ((data ?? []) as ProjectRow[]).map(mapRow);
  }

  async update(
    id: string,
    organizationId: string,
    data: UpdateProjectData,
  ): Promise<Project | null> {
    const payload: Record<string, unknown> = {};
    if (data.name !== undefined) payload.name = data.name;
    if (data.slug !== undefined) payload.slug = data.slug;
    if (data.description !== undefined) payload.description = data.description;
    if (data.status !== undefined) payload.status = data.status;
    if (Object.keys(payload).length === 0) {
      return this.findByIdAndOrganization(id, organizationId);
    }

    const { data: row, error } = await this.supabase
      .from('projects')
      .update(payload)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      if (error.code === 'PGRST116' || error.message.includes('0 rows')) {
        return null;
      }
      this.logger.error({ err: error.message }, 'update project failed');
      throw error;
    }

    return mapRow(row);
  }

  async softDelete(
    id: string,
    organizationId: string,
  ): Promise<Project | null> {
    const { data: row, error } = await this.supabase
      .from('projects')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .eq('organization_id', organizationId)
      .is('deleted_at', null)
      .select('*')
      .single();

    if (error) {
      if (error.code === 'PGRST116' || error.message.includes('0 rows')) {
        return null;
      }
      this.logger.error({ err: error.message }, 'softDelete project failed');
      throw error;
    }

    return mapRow(row);
  }
}
