import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { PROJECT_REPOSITORY } from './domain/project.repository.port';
import { SupabaseProjectRepository } from './infrastructure/supabase-project.repository';
import { ProjectsService } from './application/projects.service';
import { ProjectsController } from './presentation/projects.controller';
import { ProjectScopeGuard } from './presentation/guards/project-scope.guard';

@Module({
  imports: [DatabaseModule, OrganizationsModule, AuthModule, UsersModule],
  controllers: [ProjectsController],
  providers: [
    {
      provide: PROJECT_REPOSITORY,
      useClass: SupabaseProjectRepository,
    },
    ProjectsService,
    ProjectScopeGuard,
  ],
  exports: [PROJECT_REPOSITORY, ProjectsService, ProjectScopeGuard],
})
export class ProjectsModule {}
