import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { USER_REPOSITORY } from './domain/user.repository.port';
import { SupabaseUserRepository } from './infrastructure/supabase-user.repository';
import { UsersService } from './application/users.service';

@Module({
  imports: [DatabaseModule],
  providers: [
    {
      provide: USER_REPOSITORY,
      useClass: SupabaseUserRepository,
    },
    UsersService,
  ],
  exports: [USER_REPOSITORY, UsersService],
})
export class UsersModule {}
