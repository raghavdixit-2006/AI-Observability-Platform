/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { REDIS_CLIENT } from '../src/infrastructure/redis/redis.constants';
import {
  KAFKA_ADMIN,
  KAFKA_PRODUCER,
} from '../src/infrastructure/kafka/kafka.constants';
import { SupabaseDatabaseProbe } from '../src/infrastructure/database/supabase-database.probe';
import { MESSAGE_SUBSCRIBER } from '../src/messaging/messaging.constants';
import { USER_REPOSITORY } from '../src/users/domain/user.repository.port';
import { REFRESH_TOKEN_REPOSITORY } from '../src/auth/domain/refresh-token.repository.port';
import { createHmac, randomUUID } from 'crypto';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;

  // In-memory stubs
  const users = new Map<string, any>();
  const usersByEmail = new Map<string, any>();
  const refreshTokens = new Map<string, any>(); // hash -> token

  const pepper = 'test-jwt-refresh-pepper-32-chars-long-123456';
  const hashRefresh = (token: string) =>
    createHmac('sha256', pepper).update(token).digest('hex');

  const createUserRepo = () => ({
    findById: jest.fn(async (id: string) => users.get(id) ?? null),
    findByEmail: jest.fn(
      async (email: string) =>
        usersByEmail.get(email.toLowerCase().trim()) ?? null,
    ),
    create: jest.fn(async (data: any) => {
      const normalized = data.email.toLowerCase().trim();
      if (usersByEmail.has(normalized)) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const id = randomUUID();
      const now = new Date();
      const user = {
        id,
        email: normalized,
        displayName: data.displayName ?? null,
        passwordHash: data.passwordHash,
        emailVerifiedAt: null,
        tokenVersion: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      users.set(id, user);
      usersByEmail.set(normalized, user);
      return user;
    }),
    incrementTokenVersion: jest.fn(async (userId: string) => {
      const u = users.get(userId);
      if (u) u.tokenVersion += 1;
    }),
  });

  const createRefreshRepo = () => ({
    create: jest.fn(async (data: any) => {
      const id = randomUUID();
      const token = {
        id,
        userId: data.userId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
        revokedAt: null,
        createdAt: new Date(),
        lastUsedAt: null,
      };
      refreshTokens.set(data.tokenHash, token);
      return token;
    }),
    findByHash: jest.fn(
      async (hash: string) => refreshTokens.get(hash) ?? null,
    ),
    findActiveByHash: jest.fn(async (hash: string) => {
      const t = refreshTokens.get(hash);
      if (!t) return null;
      if (t.revokedAt) return null;
      if (t.expiresAt.getTime() < Date.now()) return null;
      return t;
    }),
    revokeByHash: jest.fn(async (hash: string) => {
      const t = refreshTokens.get(hash);
      if (t) t.revokedAt = new Date();
    }),
    revokeById: jest.fn(async (id: string) => {
      for (const t of refreshTokens.values()) {
        if (t.id === id) t.revokedAt = new Date();
      }
    }),
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue({
        on: jest.fn(),
        connect: jest.fn().mockResolvedValue(undefined),
        ping: jest.fn().mockResolvedValue('PONG'),
        quit: jest.fn().mockResolvedValue('OK'),
        disconnect: jest.fn(),
        status: 'ready',
      })
      .overrideProvider(KAFKA_PRODUCER)
      .useValue({
        connect: jest.fn().mockResolvedValue(undefined),
        send: jest.fn(),
        disconnect: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(KAFKA_ADMIN)
      .useValue({
        connect: jest.fn().mockResolvedValue(undefined),
        describeCluster: jest
          .fn()
          .mockResolvedValue({ brokers: [], clusterId: 'e2e-cluster' }),
        disconnect: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(SupabaseDatabaseProbe)
      .useValue({ ping: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(MESSAGE_SUBSCRIBER)
      .useValue({ subscribe: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(USER_REPOSITORY)
      .useValue(createUserRepo())
      .overrideProvider(REFRESH_TOKEN_REPOSITORY)
      .useValue(createRefreshRepo())
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    // Keep users across tests for flow, but refresh tokens are per-test lifecycle
    // Do not clear users to allow duplicate email test
  });

  const server = () => app.getHttpServer();

  it('registers a new user', async () => {
    const res = await request(server())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@example.com',
        password: 'StrongPass123',
        displayName: 'Alice',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe('alice@example.com');
    expect(res.body.data.displayName).toBe('Alice');
    expect(res.body.data.passwordHash).toBeUndefined();
    expect(res.body.data.id).toBeDefined();
  });

  it('rejects duplicate email with 409', async () => {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email: 'alice@example.com', password: 'StrongPass123' })
      .expect(409);
  });

  it('validates email and password', async () => {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'StrongPass123' })
      .expect(400);

    await request(server())
      .post('/api/v1/auth/register')
      .send({ email: 'bob@example.com', password: 'short' })
      .expect(400);
  });

  it('normalizes email to lowercase', async () => {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email: 'Bob@Example.Com', password: 'StrongPass123' })
      .expect(201);

    // duplicate with different case should also be 409
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email: 'bob@example.com', password: 'StrongPass123' })
      .expect(409);
  });

  let accessToken: string;
  let refreshToken: string;

  it('logs in with valid credentials', async () => {
    const res = await request(server())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'StrongPass123' })
      .expect(200);

    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();

    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;

    // JWT should contain kid and jti, tv
    const payload = JSON.parse(
      Buffer.from(accessToken.split('.')[1], 'base64url').toString(),
    );
    expect(payload.kid).toBe('v1');
    expect(payload.jti).toBeDefined();
    expect(payload.tv).toBe(0);
  });

  it('rejects login with wrong password', async () => {
    await request(server())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'wrong' })
      .expect(401);
  });

  it('rejects unauthenticated access to /me', async () => {
    await request(server()).get('/api/v1/auth/me').expect(401);
  });

  it('returns profile for authenticated user', async () => {
    const res = await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.data.email).toBe('alice@example.com');
    expect(res.body.data.tokenVersion).toBe(0);
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('rejects tampered access token', async () => {
    const tampered = accessToken.slice(0, -2) + 'ab';
    await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tampered}`)
      .expect(401);
  });

  it('rejects expired-like token after tokenVersion increment', async () => {
    // Simulate password change increment
    const user = users.get(
      [...users.values()].find((u) => u.email === 'alice@example.com').id,
    );
    user.tokenVersion = 1;

    await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);

    // Reset for further tests
    user.tokenVersion = 0;
  });

  it('refreshes tokens with rotation', async () => {
    const res = await request(server())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.refreshToken).not.toBe(refreshToken);

    // Old refresh should now be revoked
    await request(server())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Update for next tests
    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;

    // New access should work
    await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('rejects invalid refresh token', async () => {
    await request(server())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'invalid-token-value-1234567890' })
      .expect(401);
  });

  it('logs out and revokes refresh', async () => {
    await request(server())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken })
      .expect(204);

    // Refresh after logout should fail
    await request(server())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Access still valid until 15m (no denylist) — should still work
    await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('requires auth for logout', async () => {
    await request(server())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: 'any' })
      .expect(401);
  });

  it('never exposes password hash or raw refresh hash', async () => {
    // Check via me and login responses already, but also ensure DB not leaked
    const res = await request(server())
      .post('/api/v1/auth/login')
      .send({ email: 'bob@example.com', password: 'StrongPass123' })
      .expect(200);

    const bodyStr = JSON.stringify(res.body);
    expect(bodyStr).not.toContain('passwordHash');
    expect(bodyStr).not.toContain('$2b$');
    // refreshTokens map stores hash, but response should contain raw refresh (once)
    expect(res.body.data.refreshToken).toBeDefined();
    const hash = hashRefresh(res.body.data.refreshToken);
    expect(refreshTokens.has(hash)).toBe(true);
    // Ensure raw refresh is not stored as key elsewhere
    expect(refreshTokens.has(res.body.data.refreshToken)).toBe(false);
  });
});
