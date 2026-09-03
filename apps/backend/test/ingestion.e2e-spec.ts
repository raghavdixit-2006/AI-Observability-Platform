/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await */
import { INestApplication, VersioningType } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomUUID } from 'crypto';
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
import { ORGANIZATION_REPOSITORY } from '../src/organizations/domain/organization.repository.port';
import { ORGANIZATION_MEMBER_REPOSITORY } from '../src/organizations/domain/organization-member.repository.port';
import { PROJECT_REPOSITORY } from '../src/projects/domain/project.repository.port';
import { API_KEY_REPOSITORY } from '../src/api-keys/domain/api-key.repository.port';
import { MESSAGE_PUBLISHER } from '../src/messaging/messaging.constants';

describe('Ingestion (e2e) — POST /api/v1/ingest/logs', () => {
  let app: INestApplication<App>;
  let publishSpy: jest.Mock;

  const users = new Map<string, any>();
  const usersByEmail = new Map<string, any>();
  const refreshTokens = new Map<string, any>();
  const organizations = new Map<string, any>();
  const orgBySlug = new Map<string, any>();
  const members = new Map<string, Map<string, any>>();
  const projects = new Map<string, any>();
  const apiKeys = new Map<string, any>();
  const apiKeysByPrefix = new Map<string, any>();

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
      for (const t of refreshTokens.values())
        if (t.id === id) t.revokedAt = new Date();
    }),
  });

  const createOrgRepo = () => ({
    create: jest.fn(async (data: any) => {
      if (orgBySlug.has(data.slug)) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const id = randomUUID();
      const now = new Date();
      const org = {
        id,
        name: data.name,
        slug: data.slug,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      organizations.set(id, org);
      orgBySlug.set(data.slug, org);
      members.set(id, new Map());
      return org;
    }),
    findById: jest.fn(async (id: string) => organizations.get(id) ?? null),
    findBySlug: jest.fn(async (slug: string) => orgBySlug.get(slug) ?? null),
    findByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => organizations.get(id)).filter(Boolean),
    ),
    update: jest.fn(async (id: string, data: any) => {
      const org = organizations.get(id);
      if (!org) return null;
      if (data.slug && data.slug !== org.slug && orgBySlug.has(data.slug)) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      if (data.slug && data.slug !== org.slug) {
        orgBySlug.delete(org.slug);
        org.slug = data.slug;
        orgBySlug.set(data.slug, org);
      }
      if (data.name !== undefined) org.name = data.name;
      org.updatedAt = new Date();
      return org;
    }),
  });

  const createMemberRepo = () => ({
    findByOrgAndUser: jest.fn(async (orgId: string, userId: string) => {
      const m = members.get(orgId);
      if (!m) return null;
      return m.get(userId) ?? null;
    }),
    findByOrganizationId: jest.fn(async (orgId: string) => {
      const m = members.get(orgId);
      if (!m) return [];
      return Array.from(m.values());
    }),
    findByUserId: jest.fn(async (userId: string) => {
      const result: any[] = [];
      for (const [, map] of members.entries()) {
        const mem = map.get(userId);
        if (mem) result.push(mem);
      }
      return result;
    }),
    create: jest.fn(async (data: any) => {
      const orgMembers = members.get(data.organizationId);
      if (!orgMembers) throw new Error('org not found');
      if (orgMembers.has(data.userId)) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const now = new Date();
      const mem = {
        organizationId: data.organizationId,
        userId: data.userId,
        role: data.role,
        createdAt: now,
        updatedAt: now,
      };
      orgMembers.set(data.userId, mem);
      return mem;
    }),
    updateRole: jest.fn(async (orgId: string, userId: string, role: string) => {
      const orgMembers = members.get(orgId);
      if (!orgMembers) return null;
      const mem = orgMembers.get(userId);
      if (!mem) return null;
      mem.role = role;
      mem.updatedAt = new Date();
      return mem;
    }),
    remove: jest.fn(async (orgId: string, userId: string) => {
      const orgMembers = members.get(orgId);
      if (!orgMembers) return false;
      return orgMembers.delete(userId);
    }),
  });

  const createProjectRepo = () => ({
    create: jest.fn(async (data: any) => {
      for (const p of projects.values()) {
        if (
          !p.deletedAt &&
          p.organizationId === data.organizationId &&
          p.slug === data.slug
        ) {
          const err = Object.assign(new Error('duplicate'), { code: '23505' });
          throw err;
        }
      }
      const id = randomUUID();
      const now = new Date();
      const proj = {
        id,
        organizationId: data.organizationId,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        status: data.status ?? 'active',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      projects.set(id, proj);
      return proj;
    }),
    findByIdAndOrganization: jest.fn(async (id: string, orgId: string) => {
      const p = projects.get(id);
      if (!p || p.deletedAt) return null;
      if (p.organizationId !== orgId) return null;
      return p;
    }),
    findBySlugAndOrganization: jest.fn(async (slug: string, orgId: string) => {
      for (const p of projects.values())
        if (!p.deletedAt && p.organizationId === orgId && p.slug === slug)
          return p;
      return null;
    }),
    listByOrganization: jest.fn(async (orgId: string) =>
      Array.from(projects.values()).filter(
        (p) => !p.deletedAt && p.organizationId === orgId,
      ),
    ),
    update: jest.fn(async (id: string, orgId: string, data: any) => {
      const p = projects.get(id);
      if (!p || p.deletedAt || p.organizationId !== orgId) return null;
      if (data.slug && data.slug !== p.slug) {
        for (const other of projects.values())
          if (
            !other.deletedAt &&
            other.organizationId === orgId &&
            other.slug === data.slug &&
            other.id !== id
          ) {
            const err = Object.assign(new Error('duplicate'), {
              code: '23505',
            });
            throw err;
          }
        p.slug = data.slug;
      }
      if (data.name !== undefined) p.name = data.name;
      if (data.description !== undefined) p.description = data.description;
      if (data.status !== undefined) p.status = data.status;
      p.updatedAt = new Date();
      return p;
    }),
    softDelete: jest.fn(async (id: string, orgId: string) => {
      const p = projects.get(id);
      if (!p || p.deletedAt || p.organizationId !== orgId) return null;
      p.deletedAt = new Date();
      return p;
    }),
  });

  const createApiKeyRepo = () => ({
    create: jest.fn(async (data: any) => {
      if (apiKeysByPrefix.has(data.prefix)) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const id = randomUUID();
      const now = new Date();
      const key = {
        id,
        projectId: data.projectId,
        organizationId: data.organizationId,
        prefix: data.prefix,
        keyHash: data.keyHash,
        name: data.name,
        expiresAt: data.expiresAt ?? null,
        lastUsedAt: null,
        revokedAt: null,
        createdBy: data.createdBy,
        createdAt: now,
        updatedAt: now,
      };
      apiKeys.set(id, key);
      apiKeysByPrefix.set(data.prefix, key);
      return key;
    }),
    findByIdAndProject: jest.fn(
      async (id: string, projectId: string, orgId: string) => {
        const k = apiKeys.get(id);
        if (!k) return null;
        if (k.projectId !== projectId || k.organizationId !== orgId)
          return null;
        return k;
      },
    ),
    findByPrefix: jest.fn(
      async (prefix: string) => apiKeysByPrefix.get(prefix) ?? null,
    ),
    listByProject: jest.fn(async (projectId: string, orgId: string) =>
      Array.from(apiKeys.values()).filter(
        (k) => k.projectId === projectId && k.organizationId === orgId,
      ),
    ),
    revoke: jest.fn(async (id: string, projectId: string, orgId: string) => {
      const k = apiKeys.get(id);
      if (!k || k.projectId !== projectId || k.organizationId !== orgId)
        return null;
      if (k.revokedAt) return null;
      k.revokedAt = new Date();
      return k;
    }),
    updateLastUsed: jest.fn(async (id: string) => {
      const k = apiKeys.get(id);
      if (k) k.lastUsedAt = new Date();
    }),
  });

  beforeAll(async () => {
    publishSpy = jest.fn().mockResolvedValue(undefined);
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
          .mockResolvedValue({ brokers: [], clusterId: 'e2e' }),
        disconnect: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(SupabaseDatabaseProbe)
      .useValue({ ping: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(USER_REPOSITORY)
      .useValue(createUserRepo())
      .overrideProvider(REFRESH_TOKEN_REPOSITORY)
      .useValue(createRefreshRepo())
      .overrideProvider(ORGANIZATION_REPOSITORY)
      .useValue(createOrgRepo())
      .overrideProvider(ORGANIZATION_MEMBER_REPOSITORY)
      .useValue(createMemberRepo())
      .overrideProvider(PROJECT_REPOSITORY)
      .useValue(createProjectRepo())
      .overrideProvider(API_KEY_REPOSITORY)
      .useValue(createApiKeyRepo())
      .overrideProvider(MESSAGE_PUBLISHER)
      .useValue({ publish: publishSpy })
      .overrideProvider(MESSAGE_SUBSCRIBER)
      .useValue({ subscribe: jest.fn().mockResolvedValue(undefined) })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  async function registerAndLogin(
    email: string,
  ): Promise<{ userId: string; accessToken: string }> {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email, password: 'StrongPass123' })
      .expect(201);
    const login = await request(server())
      .post('/api/v1/auth/login')
      .send({ email, password: 'StrongPass123' })
      .expect(200);
    const { accessToken } = login.body.data;
    const me = await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    return { userId: me.body.data.id, accessToken };
  }

  let alice: { userId: string; accessToken: string };
  let bob: { userId: string; accessToken: string };
  let orgAId: string;
  let projAId: string;
  let orgBId: string;
  let projBId: string;
  let validRawKey: string;
  let validPrefix: string;

  it('setup', async () => {
    alice = await registerAndLogin('alice-ingest@test.com');
    bob = await registerAndLogin('bob-ingest@test.com');

    const orgA = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A Ingest', slug: 'org-a-ingest' })
      .expect(201);
    orgAId = orgA.body.data.id;
    const orgB = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B Ingest', slug: 'org-b-ingest' })
      .expect(201);
    orgBId = orgB.body.data.id;

    const projA = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Proj A', slug: 'proj-a-ingest' })
      .expect(201);
    projAId = projA.body.data.id;
    const projB = await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Proj B', slug: 'proj-b-ingest' })
      .expect(201);
    projBId = projB.body.data.id;

    const key = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects/${projAId}/api-keys`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Ingest Key' })
      .expect(201);
    validRawKey = key.body.data.rawKey;
    validPrefix = key.body.data.prefix;
    expect(validRawKey).toMatch(/^ak_(live|test)_/);
  });

  it('valid API key → 202 accepted, returns ingestionId', async () => {
    publishSpy.mockClear();
    const res = await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({
        logs: [{ level: 'info', message: 'hello world', service: 'api' }],
      })
      .expect(202);
    expect(res.body.data.ingestionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.data.ingested).toBe(1);
  });

  it('API key via Authorization Bearer also works', async () => {
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('Authorization', `Bearer ${validRawKey}`)
      .send({ logs: [{ level: 'warn', message: 'via bearer' }] })
      .expect(202);
    expect(publishSpy).toHaveBeenCalledTimes(1);
  });

  it('invalid API key → 401/403', async () => {
    await request(server())
      .post('/api/v1/ingest/logs')
      .set(
        'x-api-key',
        'ak_live_deadbeef_invalidsecret12345678901234567890123456789012',
      )
      .send({ logs: [{ level: 'info', message: 'bad' }] })
      .expect(403);

    await request(server())
      .post('/api/v1/ingest/logs')
      .send({ logs: [{ level: 'info', message: 'no key' }] })
      .expect(401);
  });

  it('revoked API key → 403', async () => {
    // Create then revoke a new key
    const created = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects/${projAId}/api-keys`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'ToRevoke' })
      .expect(201);
    const raw = created.body.data.rawKey;
    const id = created.body.data.id;
    await request(server())
      .delete(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/api-keys/${id}`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(204);

    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', raw)
      .send({ logs: [{ level: 'info', message: 'revoked' }] })
      .expect(403);
  });

  it('expired API key → 403', async () => {
    const future = new Date(Date.now() + 1000).toISOString(); // will expire quickly
    const created = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects/${projAId}/api-keys`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Expiring', expiresAt: future })
      .expect(201);
    const raw = created.body.data.rawKey;
    const id = created.body.data.id;
    // Force expire via in-memory store
    const stored = apiKeys.get(id);
    stored.expiresAt = new Date(Date.now() - 1000);

    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', raw)
      .send({ logs: [{ level: 'info', message: 'expired' }] })
      .expect(403);
  });

  it('project/org context comes from API key, not request body', async () => {
    publishSpy.mockClear();
    // Try to smuggle organizationId/projectId in body — should be rejected as unknown fields (400) or ignored
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({
        logs: [{ level: 'info', message: 'smuggle', service: 'api' }],
        organizationId: orgBId,
        projectId: projBId,
      } as any)
      .expect(400);

    // Valid request without smuggle — should still be scoped to key's project (projA, orgA)
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [{ level: 'info', message: 'legit' }] })
      .expect(202);

    const payload = publishSpy.mock.calls[0][0].payload;
    expect(payload.organizationId).toBe(orgAId);
    expect(payload.projectId).toBe(projAId);
    expect(payload.organizationId).not.toBe(orgBId);
  });

  it('cross-tenant attempt rejected — key for OrgA cannot ingest to OrgB (key is the tenant)', async () => {
    // The key is inherently scoped; there is no way to make it write to another org.
    // We prove that using a valid key for OrgA, the event's org is always OrgA, even if we try to trick via attributes
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({
        logs: [
          {
            level: 'info',
            message: 'cross',
            attributes: { organizationId: orgBId },
          },
        ],
      })
      .expect(202);
    const payload = publishSpy.mock.calls[0][0].payload;
    expect(payload.organizationId).toBe(orgAId); // from key, not attributes
    expect(payload.projectId).toBe(projAId);
  });

  it('unknown DTO fields rejected', async () => {
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [{ level: 'info', message: 'hi', foo: 'bar' } as any] })
      .expect(400);

    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [{ level: 'info', message: 'hi' }], extra: 'field' } as any)
      .expect(400);
  });

  it('empty batch and oversized batch rejected', async () => {
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [] })
      .expect(400);

    const bigBatch = Array.from({ length: 101 }, (_, i) => ({
      level: 'info' as const,
      message: `m${i}`,
    }));
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: bigBatch })
      .expect(400);
  });

  it('Kafka receives correct topic and key equals projectId', async () => {
    publishSpy.mockClear();
    const logs = [
      { level: 'info' as const, message: 'k1' },
      { level: 'error' as const, message: 'k2' },
    ];
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs })
      .expect(202);

    expect(publishSpy).toHaveBeenCalledTimes(2);
    for (const call of publishSpy.mock.calls) {
      expect(call[0].topic).toBe('telemetry.raw');
      expect(call[0].key).toBe(projAId);
    }
  });

  it('raw API key never appears in Kafka event', async () => {
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [{ level: 'info', message: 'secret check' }] })
      .expect(202);

    const payload = publishSpy.mock.calls[0][0].payload;
    const str = JSON.stringify(payload);
    expect(str).not.toContain(validRawKey);
    expect(str).not.toContain(validPrefix);
    // hash also not leaked (but prefix is in DB, not in event)
    expect(payload).not.toHaveProperty('rawKey');
    expect(payload).not.toHaveProperty('keyHash');
    expect(payload).toHaveProperty('apiKeyId');
  });

  it('event has required contract fields', async () => {
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({
        logs: [
          {
            level: 'warn',
            message: 'contract',
            service: 'worker',
            traceId: 'abc',
            attributes: { foo: 'bar' },
          },
        ],
      })
      .expect(202);

    const e = publishSpy.mock.calls[0][0].payload;
    expect(e.eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(e.ingestionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(e.organizationId).toBe(orgAId);
    expect(e.projectId).toBe(projAId);
    expect(typeof e.ingestedAt).toBe('string');
    expect(new Date(e.ingestedAt).toString()).not.toBe('Invalid Date');
    expect(e.apiKeyId).toBeDefined();
    expect(e.source.service).toBe('worker');
    expect(e.payload.message).toBe('contract');
    expect(e.v).toBe(1);
  });

  it('publisher failure returns error without false success', async () => {
    publishSpy.mockRejectedValueOnce(new Error('Kafka down'));
    const res = await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', validRawKey)
      .send({ logs: [{ level: 'info', message: 'fail' }] })
      .expect(500);
    // Should not contain ingestionId as success
    expect(res.body.success).toBe(false);
  });

  it('JWT cannot be used on ingest (only API key)', async () => {
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ logs: [{ level: 'info', message: 'jwt not allowed' }] })
      .expect(401);
  });
});
