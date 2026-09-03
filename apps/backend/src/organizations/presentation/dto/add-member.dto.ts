import { IsIn, IsString, IsUUID } from 'class-validator';
import { ORGANIZATION_ROLES } from '../../domain/organization-role';

export class AddMemberDto {
  @IsUUID()
  userId!: string;

  @IsString()
  @IsIn([...ORGANIZATION_ROLES])
  role!: (typeof ORGANIZATION_ROLES)[number];
}
