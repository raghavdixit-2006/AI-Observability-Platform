import { IsIn, IsString } from 'class-validator';
import { ORGANIZATION_ROLES } from '../../domain/organization-role';

export class UpdateMemberRoleDto {
  @IsString()
  @IsIn([...ORGANIZATION_ROLES])
  role!: (typeof ORGANIZATION_ROLES)[number];
}
