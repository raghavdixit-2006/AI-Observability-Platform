/* eslint-disable @typescript-eslint/no-unused-vars */
import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let tokenService: { verifyAccessToken: jest.Mock };
  let userRepo: { findById: jest.Mock };
  let logger: { warn: jest.Mock; setContext: jest.Mock };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    tokenService = { verifyAccessToken: jest.fn() };
    userRepo = { findById: jest.fn() };
    logger = { warn: jest.fn(), setContext: jest.fn() };

    guard = new JwtAuthGuard(
      reflector as unknown as Reflector,
      tokenService as never,
      userRepo as never,
      logger as never,
    );
  });

  const createContext = (headers: Record<string, string>) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
      }),
    }) as never;

  it('allows public routes', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    const ctx = createContext({});
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(tokenService.verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects missing header', async () => {
    const ctx = createContext({});
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects invalid scheme', async () => {
    const ctx = createContext({ authorization: 'Basic xyz' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('verifies token and attaches user', async () => {
    tokenService.verifyAccessToken.mockReturnValue({
      sub: 'u1',
      email: 'a@b.com',
      jti: 'j1',
      kid: 'v1',
      tv: 0,
    });
    userRepo.findById.mockResolvedValue({
      id: 'u1',
      tokenVersion: 0,
    });

    const request: { headers: Record<string, string>; user?: unknown } = {
      headers: { authorization: 'Bearer valid-token' },
      user: undefined,
    };
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as never;

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    const req = request as unknown as { user: { userId: string } };
    expect(req.user.userId).toBe('u1');
  });

  it('rejects when tokenVersion mismatches', async () => {
    tokenService.verifyAccessToken.mockReturnValue({
      sub: 'u1',
      email: 'a@b.com',
      jti: 'j1',
      kid: 'v1',
      tv: 0,
    });
    userRepo.findById.mockResolvedValue({ id: 'u1', tokenVersion: 1 });

    const ctx = createContext({ authorization: 'Bearer token' });
    // need to mock request with user attachment check via switchToHttp
    const headers = { authorization: 'Bearer token' };
    const fakeCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
      }),
    } as never;

    await expect(guard.canActivate(fakeCtx)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects when user not found', async () => {
    tokenService.verifyAccessToken.mockReturnValue({
      sub: 'u1',
      email: 'a@b.com',
      jti: 'j1',
      kid: 'v1',
      tv: 0,
    });
    userRepo.findById.mockResolvedValue(null);

    const ctx = createContext({ authorization: 'Bearer token' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });
});
