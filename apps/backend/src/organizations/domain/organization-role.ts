export const ORGANIZATION_ROLES = [
  'OWNER',
  'ADMIN',
  'MEMBER',
  'VIEWER',
] as const;

export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

export const ROLE_HIERARCHY: Record<OrganizationRole, number> = {
  VIEWER: 1,
  MEMBER: 2,
  ADMIN: 3,
  OWNER: 4,
};

export function isOrganizationRole(value: string): value is OrganizationRole {
  return (ORGANIZATION_ROLES as readonly string[]).includes(value);
}

export function canManageMembers(
  actorRole: OrganizationRole,
  targetRole: OrganizationRole,
  newRole?: OrganizationRole,
): boolean {
  // OWNER can manage all
  if (actorRole === 'OWNER') return true;
  // ADMIN can manage MEMBER/VIEWER, and change MEMBER/VIEWER roles, but not OWNER
  if (actorRole === 'ADMIN') {
    if (targetRole === 'OWNER' || targetRole === 'ADMIN') return false;
    if (newRole && (newRole === 'OWNER' || newRole === 'ADMIN')) {
      // ADMIN cannot promote to ADMIN/OWNER
      return false;
    }
    return true;
  }
  return false;
}
