import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { UsersModule } from '../users/users.module';
import { AuthModule } from '../auth/auth.module';
import { ORGANIZATION_REPOSITORY } from './domain/organization.repository.port';
import { ORGANIZATION_MEMBER_REPOSITORY } from './domain/organization-member.repository.port';
import { SupabaseOrganizationRepository } from './infrastructure/supabase-organization.repository';
import { SupabaseOrganizationMemberRepository } from './infrastructure/supabase-organization-member.repository';
import { OrganizationsService } from './application/organizations.service';
import { OrganizationMembersService } from './application/organization-members.service';
import { OrganizationsController } from './presentation/organizations.controller';
import { OrgMembershipGuard } from './presentation/guards/org-membership.guard';
import { RolesGuard } from './presentation/guards/roles.guard';

@Module({
  imports: [DatabaseModule, UsersModule, AuthModule],
  controllers: [OrganizationsController],
  providers: [
    {
      provide: ORGANIZATION_REPOSITORY,
      useClass: SupabaseOrganizationRepository,
    },
    {
      provide: ORGANIZATION_MEMBER_REPOSITORY,
      useClass: SupabaseOrganizationMemberRepository,
    },
    OrganizationsService,
    OrganizationMembersService,
    OrgMembershipGuard,
    RolesGuard,
  ],
  exports: [
    ORGANIZATION_REPOSITORY,
    ORGANIZATION_MEMBER_REPOSITORY,
    OrganizationsService,
    OrganizationMembersService,
    OrgMembershipGuard,
    RolesGuard,
  ],
})
export class OrganizationsModule {}
