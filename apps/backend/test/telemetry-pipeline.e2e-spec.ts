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
import { USER_REPOSITORY } from '../src/users/domain/user.repository.port';
import { REFRESH_TOKEN_REPOSITORY } from '../src/auth/domain/refresh-token.repository.port';
import { ORGANIZATION_REPOSITORY } from '../src/organizations/domain/organization.repository.port';
import { ORGANIZATION_MEMBER_REPOSITORY } from '../src/organizations/domain/organization-member.repository.port';
import { PROJECT_REPOSITORY } from '../src/projects/domain/project.repository.port';
import { API_KEY_REPOSITORY } from '../src/api-keys/domain/api-key.repository.port';
import {
  MESSAGE_PUBLISHER,
  MESSAGE_SUBSCRIBER,
} from '../src/messaging/messaging.constants';

describe('Telemetry pipeline (e2e) — ingest → raw → normalized', () => {
  let app: INestApplication<App>;
  let publishSpy: jest.Mock;
  let capturedRawHandler: {
    topic: string;
    handle: (
      payload: unknown,
      meta: { topic: string; partition: number; offset: string },
    ) => Promise<void>;
  } | null = null;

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
      if (usersByEmail.has(normalized))
        throw Object.assign(new Error('duplicate'), { code: '23505' });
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
    findByHash: jest.fn(async (h: string) => refreshTokens.get(h) ?? null),
    findActiveByHash: jest.fn(async (h: string) => {
      const t = refreshTokens.get(h);
      if (!t || t.revokedAt || t.expiresAt.getTime() < Date.now()) return null;
      return t;
    }),
    revokeByHash: jest.fn(async (h: string) => {
      const t = refreshTokens.get(h);
      if (t) t.revokedAt = new Date();
    }),
    revokeById: jest.fn(async (id: string) => {
      for (const t of refreshTokens.values())
        if (t.id === id) t.revokedAt = new Date();
    }),
  });

  const createOrgRepo = () => ({
    create: jest.fn(async (data: any) => {
      if (orgBySlug.has(data.slug))
        throw Object.assign(new Error('duplicate'), { code: '23505' });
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
      if (data.slug && data.slug !== org.slug && orgBySlug.has(data.slug))
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      if (data.slug) {
        orgBySlug.delete(org.slug);
        org.slug = data.slug;
        orgBySlug.set(data.slug, org);
      }
      if (data.name) org.name = data.name;
      org.updatedAt = new Date();
      return org;
    }),
  });

  const createMemberRepo = () => ({
    findByOrgAndUser: jest.fn(
      async (orgId: string, userId: string) =>
        members.get(orgId)?.get(userId) ?? null,
    ),
    findByOrganizationId: jest.fn(async (orgId: string) =>
      Array.from(members.get(orgId)?.values() ?? []),
    ),
    findByUserId: jest.fn(async (userId: string) => {
      const res: any[] = [];
      for (const [, map] of members.entries()) {
        const m = map.get(userId);
        if (m) res.push(m);
      }
      return res;
    }),
    create: jest.fn(async (data: any) => {
      const map = members.get(data.organizationId);
      if (!map) throw new Error('org not found');
      if (map.has(data.userId))
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      const now = new Date();
      const mem = {
        organizationId: data.organizationId,
        userId: data.userId,
        role: data.role,
        createdAt: now,
        updatedAt: now,
      };
      map.set(data.userId, mem);
      return mem;
    }),
    updateRole: jest.fn(async (orgId: string, userId: string, role: string) => {
      const mem = members.get(orgId)?.get(userId);
      if (!mem) return null;
      mem.role = role;
      mem.updatedAt = new Date();
      return mem;
    }),
    remove: jest.fn(
      async (orgId: string, userId: string) =>
        members.get(orgId)?.delete(userId) ?? false,
    ),
  });

  const createProjectRepo = () => ({
    create: jest.fn(async (data: any) => {
      for (const p of projects.values())
        if (
          !p.deletedAt &&
          p.organizationId === data.organizationId &&
          p.slug === data.slug
        )
          throw Object.assign(new Error('duplicate'), { code: '23505' });
      const id = randomUUID();
      const now = new Date();
      const proj = {
        id,
        organizationId: data.organizationId,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      projects.set(id, proj);
      return proj;
    }),
    findByIdAndOrganization: jest.fn(async (id: string, orgId: string) => {
      const p = projects.get(id);
      if (!p || p.deletedAt || p.organizationId !== orgId) return null;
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
        for (const o of projects.values())
          if (
            !o.deletedAt &&
            o.organizationId === orgId &&
            o.slug === data.slug &&
            o.id !== id
          )
            throw Object.assign(new Error('duplicate'), { code: '23505' });
        p.slug = data.slug;
      }
      if (data.name) p.name = data.name;
      if (data.description !== undefined) p.description = data.description;
      if (data.status) p.status = data.status;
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
      if (apiKeysByPrefix.has(data.prefix))
        throw Object.assign(new Error('duplicate'), { code: '23505' });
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
        if (!k || k.projectId !== projectId || k.organizationId !== orgId)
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
      if (
        !k ||
        k.projectId !== projectId ||
        k.organizationId !== orgId ||
        k.revokedAt
      )
        return null;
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
    const subscriberMock = {
      subscribe: jest
        .fn()
        .mockImplementation(
          async (handler: { topic: string; handle: unknown }) => {
            if (handler.topic === 'telemetry.raw') {
              capturedRawHandler = handler as never;
            }
          },
        ),
    };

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
      .useValue(subscriberMock)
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
  let orgId: string;
  let projectId: string;
  let rawKey: string;

  it('setup', async () => {
    alice = await registerAndLogin('alice-pipeline@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org Pipe', slug: 'org-pipe' })
      .expect(201);
    orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Proj Pipe', slug: 'proj-pipe' })
      .expect(201);
    projectId = proj.body.data.id;
    const key = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects/${projectId}/api-keys`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Pipe Key' })
      .expect(201);
    rawKey = key.body.data.rawKey;
    expect(capturedRawHandler).not.toBeNull();
    expect(capturedRawHandler?.topic).toBe('telemetry.raw');
  });

  it('ingest → telemetry.raw → normalized pipeline preserves tenant and sanitizes', async () => {
    publishSpy.mockClear();

    const res = await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', rawKey)
      .send({
        logs: [
          {
            level: 'WARN',
            message: '  hello world  ',
            service: 'My Service!',
            traceId: 'ABC123',
            attributes: {
              foo: 'bar',
              organizationId: 'attacker-org',
              projectId: 'attacker-proj',
              keep: 'yes',
              long: 'a'.repeat(2000),
            },
          },
        ],
      })
      .expect(202);

    expect(res.body.data.ingestionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.data.ingested).toBe(1);

    // Verify telemetry.raw was published with correct key and raw not leaked
    expect(publishSpy).toHaveBeenCalledTimes(1);
    const rawPublish = publishSpy.mock.calls[0][0];
    expect(rawPublish.topic).toBe('telemetry.raw');
    expect(rawPublish.key).toBe(projectId);
    const rawEvent = rawPublish.payload as Record<string, unknown>;
    expect(rawEvent.organizationId).toBe(orgId);
    expect(rawEvent.projectId).toBe(projectId);
    expect(JSON.stringify(rawEvent)).not.toContain(rawKey.split('_')[3] ?? '');
    expect(rawEvent).not.toHaveProperty('rawKey');

    // Now drive the consumer: feed the raw event into the captured handler
    publishSpy.mockClear();
    await capturedRawHandler!.handle(rawEvent, {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '0',
    });

    // Should have published to telemetry.normalized with same projectId key and preserved ids
    expect(publishSpy).toHaveBeenCalledTimes(1);
    const normPublish = publishSpy.mock.calls[0][0];
    expect(normPublish.topic).toBe('telemetry.normalized');
    expect(normPublish.key).toBe(projectId);
    const norm = normPublish.payload as Record<string, unknown>;
    expect(norm.organizationId).toBe(orgId);
    expect(norm.projectId).toBe(projectId);
    expect(norm.eventId).toBe(rawEvent.eventId);
    expect(norm.ingestionId).toBe(rawEvent.ingestionId);
    expect(norm.level).toBe('warn'); // WARN → warn
    expect(norm.message).toBe('hello world'); // trimmed
    expect((norm.source as { service: string }).service).toBe('my-service-');
    expect(norm.traceId).toBe('abc123'); // lowercased
    // Spoofed tenant in attributes must be renamed, not trusted
    const attrs = norm.attributes as Record<string, unknown>;
    expect(attrs.organizationId).toBeUndefined();
    expect(attrs._original_organizationId).toBe('attacker-org');
    expect(attrs._original_projectId).toBe('attacker-proj');
    expect(attrs.keep).toBe('yes');
    expect((attrs.long as string).length).toBe(1024);
    // Raw key never in normalized
    expect(JSON.stringify(norm)).not.toContain(rawKey);
    expect(norm).not.toHaveProperty('apiKeyId');
    expect(norm.v).toBe(1);
  });

  it('malicious attributes.organizationId does not override tenant', async () => {
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', rawKey)
      .send({
        logs: [
          {
            level: 'info',
            message: 'x',
            attributes: { organizationId: 'evil', projectId: 'evil' },
          },
        ],
      })
      .expect(202);

    const rawEvent = publishSpy.mock.calls[0][0].payload as Record<
      string,
      unknown
    >;
    publishSpy.mockClear();
    await capturedRawHandler!.handle(rawEvent, {
      topic: 'telemetry.raw',
      partition: 0,
      offset: '1',
    });
    const norm = publishSpy.mock.calls[0][0].payload as Record<string, unknown>;
    expect(norm.organizationId).toBe(orgId);
    expect(
      (norm.attributes as Record<string, unknown>)._original_organizationId,
    ).toBe('evil');
  });

  it('Kafka key remains projectId for normalized topic', async () => {
    publishSpy.mockClear();
    await request(server())
      .post('/api/v1/ingest/logs')
      .set('x-api-key', rawKey)
      .send({
        logs: [
          { level: 'info', message: 'a' },
          { level: 'error', message: 'b' },
        ],
      })
      .expect(202);

    expect(publishSpy).toHaveBeenCalledTimes(2);
    // Both raw publishes have key projectId, then after consumer they will also
    const raws = publishSpy.mock.calls.map(
      (c) => c[0].payload as Record<string, unknown>,
    );
    publishSpy.mockClear();
    for (const raw of raws) {
      await capturedRawHandler!.handle(raw, {
        topic: 'telemetry.raw',
        partition: 0,
        offset: '0',
      });
    }
    expect(publishSpy).toHaveBeenCalledTimes(2);
    for (const call of publishSpy.mock.calls) {
      expect(call[0].topic).toBe('telemetry.normalized');
      expect(call[0].key).toBe(projectId);
    }
  });
});
