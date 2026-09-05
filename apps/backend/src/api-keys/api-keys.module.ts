import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ProjectsModule } from '../projects/projects.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { API_KEY_REPOSITORY } from './domain/api-key.repository.port';
import { SupabaseApiKeyRepository } from './infrastructure/supabase-api-key.repository';
import { ApiKeyGenerator } from './infrastructure/api-key-generator';
import { ApiKeysService } from './application/api-keys.service';
import { ApiKeysController } from './presentation/api-keys.controller';
import { ApiKeyGuard } from './presentation/guards/api-key.guard';

@Module({
  imports: [
    DatabaseModule,
    OrganizationsModule,
    ProjectsModule,
    AuthModule,
    UsersModule,
  ],
  controllers: [ApiKeysController],
  providers: [
    {
      provide: API_KEY_REPOSITORY,
      useClass: SupabaseApiKeyRepository,
    },
    ApiKeyGenerator,
    ApiKeysService,
    ApiKeyGuard,
  ],
  exports: [API_KEY_REPOSITORY, ApiKeysService, ApiKeyGuard, ApiKeyGenerator],
})
export class ApiKeysModule {}
