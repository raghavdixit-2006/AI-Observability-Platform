import { SetMetadata } from '@nestjs/common';
import type { OrganizationRole } from '../../organizations/domain/organization-role';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: OrganizationRole[]) =>
  SetMetadata(ROLES_KEY, roles);
