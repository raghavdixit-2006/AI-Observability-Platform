/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';

describe('AuthService', () => {
  let userRepo: {
    findByEmail: jest.Mock;
    findById: jest.Mock;
    create: jest.Mock;
    incrementTokenVersion: jest.Mock;
  };
  let refreshRepo: {
    create: jest.Mock;
    findByHash: jest.Mock;
    findActiveByHash: jest.Mock;
    revokeByHash: jest.Mock;
  };
  let passwordHasher: { hash: jest.Mock; compare: jest.Mock };
  let tokenService: {
    signAccessToken: jest.Mock;
    generateRefreshToken: jest.Mock;
    hashRefreshToken: jest.Mock;
    refreshTokenExpiresAt: jest.Mock;
  };
  let service: AuthService;
  let logger: { info: jest.Mock; warn: jest.Mock; setContext: jest.Mock };

  beforeEach(() => {
    userRepo = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      incrementTokenVersion: jest.fn(),
    };
    refreshRepo = {
      create: jest.fn(),
      findByHash: jest.fn(),
      findActiveByHash: jest.fn(),
      revokeByHash: jest.fn(),
    };
    passwordHasher = {
      hash: jest.fn(),
      compare: jest.fn(),
    };
    tokenService = {
      signAccessToken: jest.fn(),
      generateRefreshToken: jest.fn(),
      hashRefreshToken: jest.fn(),
      refreshTokenExpiresAt: jest.fn(),
    };
    logger = { info: jest.fn(), warn: jest.fn(), setContext: jest.fn() };

    service = new AuthService(
      userRepo,
      refreshRepo as never,
      passwordHasher,
      tokenService as unknown as TokenService,
      logger as never,
    );
  });

  describe('register', () => {
    it('creates user with normalized email and hashed password', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      passwordHasher.hash.mockResolvedValue('hashed12');
      userRepo.create.mockResolvedValue({
        id: 'u1',
        email: 'test@example.com',
        passwordHash: 'hashed12',
      });

      const user = await service.register({
        email: 'Test@Example.COM ',
        password: 'StrongPass123',
        displayName: 'Test',
      });

      expect(userRepo.findByEmail).toHaveBeenCalledWith('test@example.com');
      expect(passwordHasher.hash).toHaveBeenCalledWith('StrongPass123');
      expect(userRepo.create).toHaveBeenCalledWith({
        email: 'test@example.com',
        displayName: 'Test',
        passwordHash: 'hashed12',
      });
      expect(user.email).toBe('test@example.com');
    });

    it('throws Conflict when email already exists', async () => {
      userRepo.findByEmail.mockResolvedValue({ id: 'u1' });
      await expect(
        service.register({
          email: 'test@example.com',
          password: 'StrongPass123',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('handles race duplicate via supabase 23505', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      passwordHasher.hash.mockResolvedValue('h');
      const err = Object.assign(new Error('duplicate'), { code: '23505' });
      userRepo.create.mockRejectedValue(err);

      await expect(
        service.register({ email: 'a@b.com', password: 'StrongPass123' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('validates password and issues tokens', async () => {
      userRepo.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'test@example.com',
        passwordHash: 'hash',
        tokenVersion: 0,
      });
      passwordHasher.compare.mockResolvedValue(true);
      tokenService.signAccessToken.mockReturnValue({
        token: 'access',
        jti: 'j1',
        kid: 'v1',
      });
      tokenService.generateRefreshToken.mockReturnValue('refresh-raw');
      tokenService.hashRefreshToken.mockReturnValue('hash');
      tokenService.refreshTokenExpiresAt.mockReturnValue(
        new Date(Date.now() + 604800000),
      );
      refreshRepo.create.mockResolvedValue({});

      const result = await service.login({
        email: 'test@example.com',
        password: 'StrongPass123',
      });

      expect(passwordHasher.compare).toHaveBeenCalledWith(
        'StrongPass123',
        'hash',
      );
      expect(tokenService.signAccessToken).toHaveBeenCalledWith({
        userId: 'u1',
        email: 'test@example.com',
        tokenVersion: 0,
      });
      expect(refreshRepo.create).toHaveBeenCalledWith({
        userId: 'u1',
        tokenHash: 'hash',
        expiresAt: expect.any(Date),
      });
      expect(result.accessToken).toBe('access');
      expect(result.refreshToken).toBe('refresh-raw');
    });

    it('throws Unauthorized for invalid password', async () => {
      userRepo.findByEmail.mockResolvedValue({
        id: 'u1',
        email: 'test@example.com',
        passwordHash: 'hash',
        tokenVersion: 0,
      });
      passwordHasher.compare.mockResolvedValue(false);

      await expect(
        service.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('throws Unauthorized for non-existent user', async () => {
      userRepo.findByEmail.mockResolvedValue(null);
      passwordHasher.compare.mockResolvedValue(false);

      await expect(
        service.login({ email: 'no@b.com', password: 'x' }),
      ).rejects.toThrow(UnauthorizedException);
      // dummy compare still called to mitigate timing
      expect(passwordHasher.compare).toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rotates refresh token single-use', async () => {
      tokenService.hashRefreshToken.mockReturnValue('hash-old');
      refreshRepo.findActiveByHash.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        tokenHash: 'hash-old',
      });
      userRepo.findById.mockResolvedValue({
        id: 'u1',
        email: 'a@b.com',
        tokenVersion: 0,
      });
      tokenService.signAccessToken.mockReturnValue({
        token: 'new-access',
        jti: 'j2',
        kid: 'v1',
      });
      tokenService.generateRefreshToken.mockReturnValue('new-raw');
      tokenService.hashRefreshToken
        .mockReturnValueOnce('hash-old')
        .mockReturnValueOnce('hash-new');
      tokenService.refreshTokenExpiresAt.mockReturnValue(
        new Date(Date.now() + 604800000),
      );
      refreshRepo.create.mockResolvedValue({});

      const result = await service.refresh('old-raw');

      expect(refreshRepo.revokeByHash).toHaveBeenCalledWith('hash-old');
      expect(refreshRepo.create).toHaveBeenCalledWith({
        userId: 'u1',
        tokenHash: 'hash-new',
        expiresAt: expect.any(Date),
      });
      expect(result.accessToken).toBe('new-access');
      expect(result.refreshToken).toBe('new-raw');
    });

    it('throws for revoked/expired refresh', async () => {
      tokenService.hashRefreshToken.mockReturnValue('h');
      refreshRepo.findActiveByHash.mockResolvedValue(null);

      await expect(service.refresh('bad')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('revokes refresh token idempotently', async () => {
      tokenService.hashRefreshToken.mockReturnValue('h');
      refreshRepo.findByHash.mockResolvedValue({
        id: 'r1',
        userId: 'u1',
        revokedAt: null,
      });

      await service.logout('raw');
      expect(refreshRepo.revokeByHash).toHaveBeenCalledWith('h');
    });

    it('is idempotent when token not found', async () => {
      tokenService.hashRefreshToken.mockReturnValue('h');
      refreshRepo.findByHash.mockResolvedValue(null);

      await expect(service.logout('raw')).resolves.toBeUndefined();
      expect(refreshRepo.revokeByHash).not.toHaveBeenCalled();
    });
  });
});
