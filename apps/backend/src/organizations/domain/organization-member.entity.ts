import type { OrganizationRole } from './organization-role';

export interface OrganizationMember {
  organizationId: string;
  userId: string;
  role: OrganizationRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateMemberData {
  organizationId: string;
  userId: string;
  role: OrganizationRole;
}
