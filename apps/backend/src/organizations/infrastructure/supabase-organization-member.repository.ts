/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { SUPABASE_CLIENT } from '../../infrastructure/database/database.constants';
import type { SupabaseDatabaseClient } from '../../infrastructure/database/database.providers';
import type {
  CreateMemberData,
  OrganizationMember,
} from '../domain/organization-member.entity';
import type { OrganizationRole } from '../domain/organization-role';
import type { OrganizationMemberRepository } from '../domain/organization-member.repository.port';

interface MemberRow {
  organization_id: string;
  user_id: string;
  role: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: MemberRow): OrganizationMember {
  return {
    organizationId: row.organization_id,
    userId: row.user_id,
    role: row.role as OrganizationRole,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

@Injectable()
export class SupabaseOrganizationMemberRepository implements OrganizationMemberRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: SupabaseDatabaseClient,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(SupabaseOrganizationMemberRepository.name);
  }

  async findByOrgAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMember | null> {
    const { data, error } = await this.supabase
      .from('organization_members')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      this.logger.error({ err: error.message }, 'findByOrgAndUser failed');
      throw error;
    }
    if (!data) return null;
    return mapRow(data);
  }

  async findByOrganizationId(
    organizationId: string,
  ): Promise<OrganizationMember[]> {
    const { data, error } = await this.supabase
      .from('organization_members')
      .select('*')
      .eq('organization_id', organizationId);

    if (error) {
      this.logger.error({ err: error.message }, 'findByOrganizationId failed');
      throw error;
    }
    return ((data ?? []) as MemberRow[]).map(mapRow);
  }

  async findByUserId(userId: string): Promise<OrganizationMember[]> {
    const { data, error } = await this.supabase
      .from('organization_members')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      this.logger.error({ err: error.message }, 'findByUserId failed');
      throw error;
    }
    return ((data ?? []) as MemberRow[]).map(mapRow);
  }

  async create(data: CreateMemberData): Promise<OrganizationMember> {
    const { data: row, error } = await this.supabase
      .from('organization_members')
      .insert({
        organization_id: data.organizationId,
        user_id: data.userId,
        role: data.role,
      })
      .select('*')
      .single();

    if (error) {
      this.logger.error({ err: error.message }, 'create member failed');
      throw error;
    }

    return mapRow(row);
  }

  async updateRole(
    organizationId: string,
    userId: string,
    role: OrganizationRole,
  ): Promise<OrganizationMember | null> {
    const { data, error } = await this.supabase
      .from('organization_members')
      .update({ role })
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) {
      if (error.code === 'PGRST116' || error.message.includes('0 rows')) {
        return null;
      }
      this.logger.error({ err: error.message }, 'updateRole failed');
      throw error;
    }

    return mapRow(data);
  }

  async remove(organizationId: string, userId: string): Promise<boolean> {
    const { error } = await this.supabase
      .from('organization_members')
      .delete()
      .eq('organization_id', organizationId)
      .eq('user_id', userId)
      .select('*');

    if (error) {
      this.logger.error({ err: error.message }, 'remove member failed');
      throw error;
    }

    // Supabase delete with select returns data array; if no error, consider success (idempotent)
    return true;
  }
}
