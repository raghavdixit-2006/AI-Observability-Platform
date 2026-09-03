import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { User } from '../../users/domain/user.entity';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../../users/domain/user.repository.port';
import { PASSWORD_HASHER } from './password-hasher.port';
import type { PasswordHasher } from './password-hasher.port';
import {
  REFRESH_TOKEN_REPOSITORY,
  type RefreshTokenRepository,
} from '../domain/refresh-token.repository.port';
import { TokenService } from './token.service';

@Injectable()
export class AuthService {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
    @Inject(REFRESH_TOKEN_REPOSITORY)
    private readonly refreshTokenRepository: RefreshTokenRepository,
    @Inject(PASSWORD_HASHER)
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(AuthService.name);
  }

  async register(data: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<User> {
    const normalizedEmail = data.email.toLowerCase().trim();

    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const passwordHash = await this.passwordHasher.hash(data.password);

    try {
      const user = await this.userRepository.create({
        email: normalizedEmail,
        displayName: data.displayName ?? null,
        passwordHash,
      });

      this.logger.info({ userId: user.id }, 'User registered');

      return user;
    } catch (error) {
      // Supabase unique violation may still occur under race
      if (
        error instanceof Error &&
        (error.message.toLowerCase().includes('duplicate') ||
          (error as unknown as { code?: string }).code === '23505')
      ) {
        throw new ConflictException('Email already in use');
      }
      throw error;
    }
  }

  async login(data: {
    email: string;
    password: string;
  }): Promise<{ accessToken: string; refreshToken: string; user: User }> {
    const normalizedEmail = data.email.toLowerCase().trim();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    if (!user) {
      // Constant-time dummy compare to mitigate timing oracle for non-existent user
      await this.passwordHasher.compare(
        data.password,
        '$2b$12$dummyhashdummyhashdummyhashdummyhashdummyhashdummyhas',
      );
      throw new UnauthorizedException('Invalid credentials');
    }

    const isValid = await this.passwordHasher.compare(
      data.password,
      user.passwordHash,
    );

    if (!isValid) {
      this.logger.warn({ email: normalizedEmail }, 'Failed login attempt');
      throw new UnauthorizedException('Invalid credentials');
    }

    const { token: accessToken } = this.tokenService.signAccessToken({
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    });

    const refreshToken = this.tokenService.generateRefreshToken();
    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    const expiresAt = this.tokenService.refreshTokenExpiresAt();

    await this.refreshTokenRepository.create({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    this.logger.info({ userId: user.id }, 'User logged in');

    return { accessToken, refreshToken, user };
  }

  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    user: User;
  }> {
    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    const stored =
      await this.refreshTokenRepository.findActiveByHash(tokenHash);

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.userRepository.findById(stored.userId);
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Single-use rotation: revoke old token first
    await this.refreshTokenRepository.revokeByHash(tokenHash);

    const { token: accessToken } = this.tokenService.signAccessToken({
      userId: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    });

    const newRefreshToken = this.tokenService.generateRefreshToken();
    const newHash = this.tokenService.hashRefreshToken(newRefreshToken);
    const expiresAt = this.tokenService.refreshTokenExpiresAt();

    await this.refreshTokenRepository.create({
      userId: user.id,
      tokenHash: newHash,
      expiresAt,
    });

    this.logger.info({ userId: user.id }, 'Refresh token rotated');

    return { accessToken, refreshToken: newRefreshToken, user };
  }

  /**
   * Normal logout: revokes only the presented refresh token.
   * Existing access JWT remains valid until its natural expiry (≤15 min) — bounded window.
   * For immediate revocation of all access tokens, use logout-all / password change
   * which increments `users.token_version` (not done here).
   */
  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.tokenService.hashRefreshToken(refreshToken);
    const stored = await this.refreshTokenRepository.findByHash(tokenHash);

    // Idempotent: if token not found or already revoked, still succeed (do not leak existence)
    if (!stored) return;

    if (!stored.revokedAt) {
      await this.refreshTokenRepository.revokeByHash(tokenHash);
      this.logger.info({ userId: stored.userId }, 'User logged out');
    }
  }

  async getProfile(userId: string): Promise<User> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    return user;
  }
}
