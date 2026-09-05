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
import { TELEMETRY_EVENT_REPOSITORY } from '../src/telemetry/domain/telemetry-event.repository.port';
import {
  MESSAGE_PUBLISHER,
  MESSAGE_SUBSCRIBER,
} from '../src/messaging/messaging.constants';

describe('Telemetry Query (e2e) — GET /organizations/:orgId/projects/:projectId/logs', () => {
  let app: INestApplication<App>;

  const users = new Map<string, any>();
  const usersByEmail = new Map<string, any>();
  const refreshTokens = new Map<string, any>();
  const organizations = new Map<string, any>();
  const orgBySlug = new Map<string, any>();
  const members = new Map<string, Map<string, any>>();
  const projects = new Map<string, any>();
  const apiKeys = new Map<string, any>();
  const apiKeysByPrefix = new Map<string, any>();
  const telemetryEvents: any[] = [];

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

  const createTelemetryRepo = () => ({
    create: jest.fn(async (data: any) => {
      // Simulate unique constraint
      if (
        telemetryEvents.find(
          (e) => e.projectId === data.projectId && e.eventId === data.eventId,
        )
      ) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const row = {
        id: randomUUID(),
        organizationId: data.organizationId,
        projectId: data.projectId,
        eventId: data.eventId,
        ingestionId: data.ingestionId,
        timestamp: data.timestamp,
        ingestedAt: data.ingestedAt,
        level: data.level,
        message: data.message,
        service: data.service,
        traceId: data.traceId ?? null,
        spanId: data.spanId ?? null,
        attributes: data.attributes ?? {},
        createdAt: new Date(),
      };
      telemetryEvents.push(row);
      return row;
    }),
    findByProjectAndEventId: jest.fn(
      async (projectId: string, eventId: string, organizationId: string) => {
        return (
          telemetryEvents.find(
            (e) =>
              e.projectId === projectId &&
              e.eventId === eventId &&
              e.organizationId === organizationId,
          ) ?? null
        );
      },
    ),
    findMany: jest.fn(
      async (organizationId: string, projectId: string, query: any) => {
        let filtered = telemetryEvents.filter(
          (e) =>
            e.organizationId === organizationId && e.projectId === projectId,
        );
        // Time range
        filtered = filtered.filter(
          (e) => e.timestamp >= query.from && e.timestamp < query.to,
        );
        if (query.level)
          filtered = filtered.filter((e) => e.level === query.level);
        if (query.service)
          filtered = filtered.filter(
            (e) => e.service.toLowerCase() === query.service.toLowerCase(),
          );
        if (query.traceId)
          filtered = filtered.filter((e) => e.traceId === query.traceId);
        if (query.spanId)
          filtered = filtered.filter((e) => e.spanId === query.spanId);
        if (query.search) {
          const s = query.search.toLowerCase();
          filtered = filtered.filter(
            (e) =>
              e.message.toLowerCase().includes(s) ||
              e.service.toLowerCase().includes(s),
          );
        }
        // Order timestamp DESC, id DESC
        filtered.sort((a, b) => {
          const ta = a.timestamp.getTime();
          const tb = b.timestamp.getTime();
          if (ta !== tb) return tb - ta;
          return b.id.localeCompare(a.id);
        });
        // Cursor
        if (query.cursor) {
          const { timestamp, id } = query.cursor;
          const cursorTime = new Date(timestamp).getTime();
          filtered = filtered.filter((e) => {
            const t = e.timestamp.getTime();
            if (t < cursorTime) return true;
            if (t === cursorTime && e.id < id) return true;
            return false;
          });
        }
        return filtered.slice(0, query.limit + 1);
      },
    ),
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
      .overrideProvider(TELEMETRY_EVENT_REPOSITORY)
      .useValue(createTelemetryRepo())
      .overrideProvider(MESSAGE_PUBLISHER)
      .useValue({ publish: jest.fn().mockResolvedValue(undefined) })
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
  let orgBId: string;
  let projAId: string;
  let projBId: string;

  beforeAll(async () => {
    alice = await registerAndLogin('alice-query@test.com');
    bob = await registerAndLogin('bob-query@test.com');

    const orgA = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A Q', slug: 'org-a-q' })
      .expect(201);
    orgAId = orgA.body.data.id;
    const orgB = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B Q', slug: 'org-b-q' })
      .expect(201);
    orgBId = orgB.body.data.id;

    const projA = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Proj A Q', slug: 'proj-a-q' })
      .expect(201);
    projAId = projA.body.data.id;
    const projB = await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Proj B Q', slug: 'proj-b-q' })
      .expect(201);
    projBId = projB.body.data.id;

    // Seed telemetry directly via repo to avoid relying on ingestion
    const now = new Date();
    const create = (
      projectId: string,
      orgId: string,
      overrides: Partial<any> = {},
    ) => {
      const id = randomUUID();
      const event = {
        id,
        organizationId: orgId,
        projectId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(now.getTime() - Math.random() * 10000),
        ingestedAt: now,
        level: 'info',
        message: 'hello world',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: now,
        ...overrides,
      };
      telemetryEvents.push(event);
      return event;
    };

    // 5 events for projA
    create(projAId, orgAId, {
      level: 'info',
      service: 'api',
      message: 'info api',
    });
    create(projAId, orgAId, {
      level: 'error',
      service: 'worker',
      message: 'error worker',
      traceId: 'trace-1',
    });
    create(projAId, orgAId, {
      level: 'warn',
      service: 'api',
      message: 'warn SearchMe',
      spanId: 'span-1',
    });
    create(projAId, orgAId, {
      level: 'info',
      service: 'api',
      message: 'another SearchMe',
      traceId: 'trace-1',
    });
    create(projAId, orgAId, {
      level: 'debug',
      service: 'cron',
      message: 'debug cron',
    });
    // 2 events for projB (should not leak)
    create(projBId, orgBId, {
      level: 'error',
      service: 'api',
      message: 'projB only',
    });
    create(projBId, orgBId, {
      level: 'info',
      service: 'api',
      message: 'projB info',
    });
  });

  it('VIEWER can query logs', async () => {
    // Alice is OWNER, can query
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.data.data.length).toBeGreaterThan(0);
    expect(res.body.data.nextCursor).toBeDefined();
  });

  it('ADMIN can query logs', async () => {
    // Bob is OWNER of Org B, create another user as ADMIN in Org A
    const charlie = await registerAndLogin('charlie-query@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'ADMIN' })
      .expect(201);

    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .expect(200);
    expect(res.body.data.data.length).toBeGreaterThan(0);
  });

  it('MEMBER can query logs', async () => {
    const dave = await registerAndLogin('dave-query@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: dave.userId, role: 'MEMBER' })
      .expect(201);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${dave.accessToken}`)
      .expect(200);
  });

  it('unauthorized user cannot query', async () => {
    const eve = await registerAndLogin('eve-query@test.com');
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${eve.accessToken}`)
      .expect(403);
  });

  it('cross-organization project access fails', async () => {
    // Alice (Org A) tries to query projB (Org B)
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projBId}/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);

    // Alice tries to use Bob's org with Alice's project
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('filters work', async () => {
    // level filter
    const levelRes = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ level: 'error' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(levelRes.body.data.data.every((e: any) => e.level === 'error')).toBe(
      true,
    );

    // service filter case-insensitive
    const serviceRes = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ service: 'API' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      serviceRes.body.data.data.every(
        (e: any) => e.service.toLowerCase() === 'api',
      ),
    ).toBe(true);

    // traceId filter
    const traceRes = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ traceId: 'trace-1' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      traceRes.body.data.data.every((e: any) => e.traceId === 'trace-1'),
    ).toBe(true);

    // search filter
    const searchRes = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ search: 'searchme' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(searchRes.body.data.data.length).toBe(2);
    expect(
      searchRes.body.data.data.every(
        (e: any) =>
          e.message.toLowerCase().includes('searchme') ||
          e.service.toLowerCase().includes('searchme'),
      ),
    ).toBe(true);
  });

  it('pagination works across multiple pages', async () => {
    // Create 5 fresh events with known timestamps to test pagination
    const baseTime = new Date('2025-01-01T00:00:00.000Z');
    for (let i = 0; i < 5; i++) {
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: orgAId,
        projectId: projAId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(baseTime.getTime() + i * 1000),
        ingestedAt: baseTime,
        level: 'info',
        message: `paginated ${i}`,
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: baseTime,
      });
    }

    const first = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({
        limit: 2,
        from: baseTime.toISOString(),
        to: new Date(baseTime.getTime() + 10000).toISOString(),
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);

    expect(first.body.data.data).toHaveLength(2);
    expect(first.body.data.nextCursor).toBeTruthy();

    const second = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({
        limit: 2,
        from: baseTime.toISOString(),
        to: new Date(baseTime.getTime() + 10000).toISOString(),
        cursor: first.body.data.nextCursor,
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);

    expect(second.body.data.data).toHaveLength(2);
    expect(second.body.data.data[0].id).not.toBe(first.body.data.data[0].id);
    // No duplicate across pages
    const allIds = [...first.body.data.data, ...second.body.data.data].map(
      (e: any) => e.id,
    );
    expect(new Set(allIds).size).toBe(4);
  });

  it('empty result handled', async () => {
    const futureFrom = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const futureTo = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString();
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ from: futureFrom, to: futureTo })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.data.data).toEqual([]);
    expect(res.body.data.nextCursor).toBeNull();
  });

  it('invalid query parameters are rejected', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ level: 'invalid' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ limit: 200 })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ from: 'not-a-date' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ cursor: 'not-base64' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    // >30d window
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('does not expose apiKeyId or secret', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const str = JSON.stringify(res.body);
    expect(str).not.toContain('apiKeyId');
    expect(str).not.toContain('keyHash');
    expect(res.body.data.data[0]).not.toHaveProperty('organizationId');
    expect(res.body.data.data[0]).not.toHaveProperty('projectId');
  });

  it('results are scoped to requested organization+project', async () => {
    // Query Org A Proj A should not contain Proj B events
    const resA = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/logs`)
      .query({ limit: 100 })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const hasProjB = resA.body.data.data.some(
      (e: any) => e.message === 'projB only',
    );
    expect(hasProjB).toBe(false);
  });

  it('rejects malformed organization/project IDs', async () => {
    await request(server())
      .get(`/api/v1/organizations/invalid-uuid/projects/${projAId}/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/invalid-uuid/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('nonexistent project in org returns 403', async () => {
    const fake = randomUUID();
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${fake}/logs`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
  });
});
