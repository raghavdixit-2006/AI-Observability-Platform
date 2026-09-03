import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { UsersModule } from '../users/users.module';
import { AuthService } from './application/auth.service';
import { TokenService } from './application/token.service';
import { PASSWORD_HASHER } from './application/password-hasher.port';
import { BcryptPasswordHasher } from './infrastructure/bcrypt-password-hasher';
import { HmacTokenHasher } from './infrastructure/hmac-token-hasher';
import { SupabaseRefreshTokenRepository } from './infrastructure/supabase-refresh-token.repository';
import { REFRESH_TOKEN_REPOSITORY } from './domain/refresh-token.repository.port';
import { AuthController } from './presentation/auth.controller';
import { JwtAuthGuard } from './presentation/jwt-auth.guard';

@Module({
  imports: [
    DatabaseModule,
    UsersModule,
    // JwtModule is used only as a thin wrapper around jsonwebtoken; secrets are supplied per-sign/verify via TokenService (kid rotation).
    JwtModule.register({}),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    HmacTokenHasher,
    JwtAuthGuard,
    {
      provide: PASSWORD_HASHER,
      useClass: BcryptPasswordHasher,
    },
    {
      provide: REFRESH_TOKEN_REPOSITORY,
      useClass: SupabaseRefreshTokenRepository,
    },
  ],
  exports: [AuthService, TokenService, JwtAuthGuard],
})
export class AuthModule {}
