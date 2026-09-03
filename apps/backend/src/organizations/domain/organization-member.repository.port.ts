import type {
  CreateMemberData,
  OrganizationMember,
} from './organization-member.entity';
import type { OrganizationRole } from './organization-role';

export const ORGANIZATION_MEMBER_REPOSITORY = Symbol(
  'ORGANIZATION_MEMBER_REPOSITORY',
);

export interface OrganizationMemberRepository {
  findByOrgAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMember | null>;
  findByOrganizationId(organizationId: string): Promise<OrganizationMember[]>;
  findByUserId(userId: string): Promise<OrganizationMember[]>;
  create(data: CreateMemberData): Promise<OrganizationMember>;
  updateRole(
    organizationId: string,
    userId: string,
    role: OrganizationRole,
  ): Promise<OrganizationMember | null>;
  remove(organizationId: string, userId: string): Promise<boolean>;
}
