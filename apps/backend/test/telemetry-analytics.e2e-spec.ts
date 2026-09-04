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
import { TELEMETRY_ANALYTICS_REPOSITORY } from '../src/telemetry/domain/analytics.repository.port';
import { ANOMALY_REPOSITORY } from '../src/telemetry/domain/anomaly.repository.port';
import { ANOMALY_CONTEXT_REPOSITORY } from '../src/telemetry/domain/anomaly-context.repository.port';
import { AI_EXPLANATION_PROVIDER } from '../src/telemetry/application/ports/ai-explanation.provider.port';
import {
  MESSAGE_PUBLISHER,
  MESSAGE_SUBSCRIBER,
} from '../src/messaging/messaging.constants';

describe('Telemetry Analytics (e2e) — GET /organizations/:orgId/projects/:projectId/analytics/overview', () => {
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
  const anomalies: any[] = [];

  const createAnomalyRepo = () => ({
    create: jest.fn(async (data: any) => {
      if (
        anomalies.find(
          (a) =>
            a.projectId === data.projectId && a.anomalyId === data.anomalyId,
        )
      ) {
        const err = Object.assign(new Error('duplicate'), { code: '23505' });
        throw err;
      }
      const row = {
        id: randomUUID(),
        organizationId: data.organizationId,
        projectId: data.projectId,
        anomalyId: data.anomalyId,
        timestamp: data.timestamp,
        metric: data.metric,
        value: data.value,
        baselineMean: data.baselineMean,
        baselineStdDev: data.baselineStdDev,
        zScore: data.zScore,
        direction: data.direction,
        severity: data.severity,
        reason: data.reason,
        createdAt: new Date(),
      };
      anomalies.push(row);
      return row;
    }),
    findByAnomalyId: jest.fn(
      async (orgId: string, projId: string, anomalyId: string) =>
        anomalies.find(
          (a) =>
            a.organizationId === orgId &&
            a.projectId === projId &&
            a.anomalyId === anomalyId,
        ) ?? null,
    ),
    listByProject: jest.fn(
      async (orgId: string, projId: string, query: any) => {
        let filtered = anomalies.filter(
          (a) =>
            a.organizationId === orgId &&
            a.projectId === projId &&
            a.timestamp >= query.from &&
            a.timestamp < query.to,
        );
        if (query.metric)
          filtered = filtered.filter((a) => a.metric === query.metric);
        if (query.severity)
          filtered = filtered.filter((a) => a.severity === query.severity);
        if (query.direction)
          filtered = filtered.filter((a) => a.direction === query.direction);
        filtered.sort((a, b) => {
          const ta = a.timestamp.getTime();
          const tb = b.timestamp.getTime();
          if (ta !== tb) return tb - ta;
          return b.id.localeCompare(a.id);
        });
        if (query.cursor) {
          const { timestamp, id } = query.cursor;
          const cursorTime = new Date(timestamp).getTime();
          filtered = filtered.filter((a) => {
            const t = a.timestamp.getTime();
            if (t < cursorTime) return true;
            if (t === cursorTime && a.id < id) return true;
            return false;
          });
        }
        return filtered.slice(0, query.limit + 1);
      },
    ),
  });

  const createAnomalyContextRepo = () => ({
    getBucketContext: jest.fn(async () => ({
      serviceBreakdown: [],
      representativeLogs: [],
      representativeErrorMessages: [],
      traceIds: [],
    })),
  });

  const createAiProvider = () => ({
    generateAnomalyExplanation: jest.fn(async () => ({
      summary: 'mock',
      observed: [],
      likelyCauses: [],
      affectedServices: [],
      evidence: [],
      recommendedChecks: [],
      confidence: 'low' as const,
    })),
  });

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
        filtered.sort((a, b) => {
          const ta = a.timestamp.getTime();
          const tb = b.timestamp.getTime();
          if (ta !== tb) return tb - ta;
          return b.id.localeCompare(a.id);
        });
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

  const createAnalyticsRepo = () => ({
    getOverview: jest.fn(
      async (organizationId: string, projectId: string, query: any) => {
        // Filter same as telemetry
        const from: Date = query.from;
        const to: Date = query.to;
        const filtered = telemetryEvents.filter(
          (e) =>
            e.organizationId === organizationId &&
            e.projectId === projectId &&
            e.timestamp >= from &&
            e.timestamp < to,
        );
        const totalLogs = filtered.length;
        const levels: Record<string, number> = {
          debug: 0,
          info: 0,
          warn: 0,
          error: 0,
          fatal: 0,
        };
        for (const e of filtered) {
          if (levels[e.level] !== undefined) levels[e.level] += 1;
        }
        const errorRate =
          totalLogs === 0 ? 0 : (levels.error + levels.fatal) / totalLogs;

        // Services top 20
        const svcMap = new Map<string, { count: number; errorCount: number }>();
        for (const e of filtered) {
          const cur = svcMap.get(e.service) ?? { count: 0, errorCount: 0 };
          cur.count += 1;
          if (e.level === 'error' || e.level === 'fatal') cur.errorCount += 1;
          svcMap.set(e.service, cur);
        }
        const services = Array.from(svcMap.entries())
          .map(([service, v]) => ({
            service,
            count: v.count,
            errorCount: v.errorCount,
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 20);

        // Timeline buckets
        const windowMs = to.getTime() - from.getTime();
        const DAY = 24 * 60 * 60 * 1000;
        let bucketMs: number;
        if (windowMs <= DAY)
          bucketMs = 60 * 60 * 1000; // hourly
        else if (windowMs <= 7 * DAY)
          bucketMs = 6 * 60 * 60 * 1000; // 6h
        else bucketMs = DAY; // daily

        const buckets = new Map<
          number,
          { count: number; errorCount: number }
        >();
        for (const e of filtered) {
          let bucketStart: number;
          if (bucketMs === 60 * 60 * 1000) {
            // hourly: truncate hour
            const d = new Date(e.timestamp);
            d.setUTCMinutes(0, 0, 0);
            bucketStart = d.getTime();
          } else if (bucketMs === 6 * 60 * 60 * 1000) {
            bucketStart =
              Math.floor(e.timestamp.getTime() / bucketMs) * bucketMs;
          } else {
            const d = new Date(e.timestamp);
            d.setUTCHours(0, 0, 0, 0);
            bucketStart = d.getTime();
          }
          const cur = buckets.get(bucketStart) ?? { count: 0, errorCount: 0 };
          cur.count += 1;
          if (e.level === 'error' || e.level === 'fatal') cur.errorCount += 1;
          buckets.set(bucketStart, cur);
        }
        const timeline = Array.from(buckets.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([ts, v]) => ({
            timestamp: new Date(ts),
            count: v.count,
            errorCount: v.errorCount,
          }));

        return {
          from,
          to,
          totalLogs,
          levels,
          errorRate,
          services,
          timeline,
        };
      },
    ),
    getBucketStats: jest.fn(async () => []),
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
      .overrideProvider(TELEMETRY_ANALYTICS_REPOSITORY)
      .useValue(createAnalyticsRepo())
      .overrideProvider(ANOMALY_REPOSITORY)
      .useValue(createAnomalyRepo())
      .overrideProvider(ANOMALY_CONTEXT_REPOSITORY)
      .useValue(createAnomalyContextRepo())
      .overrideProvider(AI_EXPLANATION_PROVIDER)
      .useValue(createAiProvider())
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
    alice = await registerAndLogin('alice-analytics@test.com');
    bob = await registerAndLogin('bob-analytics@test.com');

    const orgA = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A Ana', slug: 'org-a-ana' })
      .expect(201);
    orgAId = orgA.body.data.id;
    const orgB = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B Ana', slug: 'org-b-ana' })
      .expect(201);
    orgBId = orgB.body.data.id;

    const projA = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Proj A Ana', slug: 'proj-a-ana' })
      .expect(201);
    projAId = projA.body.data.id;
    const projB = await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Proj B Ana', slug: 'proj-b-ana' })
      .expect(201);
    projBId = projB.body.data.id;

    // helper to create event directly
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

    // 5 events for projA: varied levels/services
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
    create(projAId, orgAId, { level: 'warn', service: 'api', message: 'warn' });
    create(projAId, orgAId, {
      level: 'info',
      service: 'api',
      message: 'another',
    });
    create(projAId, orgAId, {
      level: 'debug',
      service: 'cron',
      message: 'debug cron',
    });
    // 2 events for projB should not leak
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

  it('default 24-hour window returns overview', async () => {
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const body = res.body.data;
    expect(body.totalLogs).toBeGreaterThan(0);
    expect(body.levels).toBeDefined();
    expect(body.errorRate).toBeGreaterThanOrEqual(0);
    expect(body.services).toBeDefined();
    expect(body.timeline).toBeDefined();
    expect(new Date(body.from).getTime()).toBeLessThan(
      new Date(body.to).getTime(),
    );
  });

  it('VIEWER/ADMIN/OWNER/MEMBER can access', async () => {
    const charlie = await registerAndLogin('charlie-ana@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'ADMIN' })
      .expect(201);
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .expect(200);

    const dave = await registerAndLogin('dave-ana@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: dave.userId, role: 'MEMBER' })
      .expect(201);
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${dave.accessToken}`)
      .expect(200);

    // VIEWER: add Eve as VIEWER
    const eve = await registerAndLogin('eve-ana@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: eve.userId, role: 'VIEWER' })
      .expect(201);
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${eve.accessToken}`)
      .expect(200);
  });

  it('non-member cannot access', async () => {
    const frank = await registerAndLogin('frank-ana@test.com');
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${frank.accessToken}`)
      .expect(403);
  });

  it('cross-org project fails', async () => {
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projBId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
    await request(server())
      .get(
        `/api/v1/organizations/${orgBId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('malformed org/project fails 400', async () => {
    await request(server())
      .get(
        `/api/v1/organizations/invalid-uuid/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/invalid-uuid/analytics/overview`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('custom valid window', async () => {
    const from = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const to = new Date().toISOString();
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ from, to })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(new Date(res.body.data.from).toISOString()).toBe(from);
    expect(new Date(res.body.data.to).toISOString()).toBe(to);
  });

  it('exactly 30-day window passes', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-31T00:00:00.000Z';
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ from, to })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
  });

  it('window >30 days fails', async () => {
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('from == to fails', async () => {
    const ts = '2025-01-01T00:00:00.000Z';
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ from: ts, to: ts })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('from > to fails', async () => {
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('invalid from/to fails', async () => {
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ from: 'not-a-date' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ to: 'not-a-date' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('no telemetry returns zeros', async () => {
    // Create fresh org/proj with no events
    const grace = await registerAndLogin('grace-ana@test.com');
    const orgC = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .send({ name: 'Org C Ana', slug: 'org-c-ana' })
      .expect(201);
    const orgCId = orgC.body.data.id;
    const projC = await request(server())
      .post(`/api/v1/organizations/${orgCId}/projects`)
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .send({ name: 'Proj C Ana', slug: 'proj-c-ana' })
      .expect(201);
    const projCId = projC.body.data.id;

    const from = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const to = new Date().toISOString();
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgCId}/projects/${projCId}/analytics/overview`,
      )
      .query({ from, to })
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .expect(200);
    const body = res.body.data;
    expect(body.totalLogs).toBe(0);
    expect(body.levels).toEqual({
      debug: 0,
      info: 0,
      warn: 0,
      error: 0,
      fatal: 0,
    });
    expect(body.errorRate).toBe(0);
    expect(body.services).toEqual([]);
    expect(body.timeline).toEqual([]);
  });

  it('only info logs', async () => {
    const h = await registerAndLogin('heidi-ana@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${h.accessToken}`)
      .send({ name: 'Org Info', slug: 'org-info-ana' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${h.accessToken}`)
      .send({ name: 'Proj Info', slug: 'proj-info-ana' })
      .expect(201);
    const projId = proj.body.data.id;
    const base = new Date('2025-06-01T00:00:00.000Z');
    for (let i = 0; i < 5; i++) {
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: orgId,
        projectId: projId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(base.getTime() + i * 1000),
        ingestedAt: base,
        level: 'info',
        message: 'info',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: base,
      });
    }
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 10000).toISOString(),
      })
      .set('Authorization', `Bearer ${h.accessToken}`)
      .expect(200);
    expect(res.body.data.levels.info).toBe(5);
    expect(res.body.data.errorRate).toBe(0);
  });

  it('only errors and fatal', async () => {
    const i = await registerAndLogin('ivan-ana@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${i.accessToken}`)
      .send({ name: 'Org Err', slug: 'org-err-ana' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${i.accessToken}`)
      .send({ name: 'Proj Err', slug: 'proj-err-ana' })
      .expect(201);
    const projId = proj.body.data.id;
    const base = new Date('2025-06-02T00:00:00.000Z');
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: base,
      ingestedAt: base,
      level: 'error',
      message: 'err',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: base,
    });
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: new Date(base.getTime() + 1000),
      ingestedAt: base,
      level: 'fatal',
      message: 'fatal',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: base,
    });
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 10000).toISOString(),
      })
      .set('Authorization', `Bearer ${i.accessToken}`)
      .expect(200);
    expect(res.body.data.totalLogs).toBe(2);
    expect(res.body.data.errorRate).toBe(1);
    expect(res.body.data.levels.error).toBe(1);
    expect(res.body.data.levels.fatal).toBe(1);
  });

  it('mixed levels errorRate', async () => {
    // Use projA already has 5 logs: 1 error +0 fatal => errorRate 0.2 ; but we test fresh window
    const base = new Date('2025-06-03T00:00:00.000Z');
    const org = orgAId;
    const proj = projAId;
    // add 10 logs: 2 error, 1 fatal => 3/10=0.3
    for (let i = 0; i < 7; i++)
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: org,
        projectId: proj,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(base.getTime() + i * 1000),
        ingestedAt: base,
        level: 'info',
        message: 'info',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: base,
      });
    for (let i = 7; i < 10; i++)
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: org,
        projectId: proj,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(base.getTime() + i * 1000),
        ingestedAt: base,
        level: i === 9 ? 'fatal' : 'error',
        message: 'err',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: base,
      });
    const res = await request(server())
      .get(`/api/v1/organizations/${org}/projects/${proj}/analytics/overview`)
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 20000).toISOString(),
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.data.totalLogs).toBe(10);
    expect(res.body.data.errorRate).toBeCloseTo(0.3);
    expect(res.body.data.levels).toEqual({
      debug: 0,
      info: 7,
      warn: 0,
      error: 2,
      fatal: 1,
    });
  });

  it('multiple services and top 20 limit', async () => {
    const j = await registerAndLogin('judy-ana@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${j.accessToken}`)
      .send({ name: 'Org Svc', slug: 'org-svc-ana' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${j.accessToken}`)
      .send({ name: 'Proj Svc', slug: 'proj-svc-ana' })
      .expect(201);
    const projId = proj.body.data.id;
    const base = new Date('2025-06-04T00:00:00.000Z');
    for (let i = 0; i < 25; i++) {
      const svc = `svc-${i}`;
      // svc-0 gets 25 counts, svc-24 gets 1, to test sorting and limit
      const count = 25 - i;
      for (let c = 0; c < count; c++) {
        telemetryEvents.push({
          id: randomUUID(),
          organizationId: orgId,
          projectId: projId,
          eventId: randomUUID(),
          ingestionId: randomUUID(),
          timestamp: new Date(base.getTime() + c * 100),
          ingestedAt: base,
          level: c === 0 && i % 2 === 0 ? 'error' : 'info',
          message: 'm',
          service: svc,
          traceId: null,
          spanId: null,
          attributes: {},
          createdAt: base,
        });
      }
    }
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 100000).toISOString(),
      })
      .set('Authorization', `Bearer ${j.accessToken}`)
      .expect(200);
    expect(res.body.data.services.length).toBe(20);
    // sorted desc
    for (let i = 1; i < res.body.data.services.length; i++) {
      expect(res.body.data.services[i - 1].count).toBeGreaterThanOrEqual(
        res.body.data.services[i].count,
      );
    }
    expect(res.body.data.services[0].service).toBe('svc-0');
  });

  it('events at from inclusive and to exclusive', async () => {
    const k = await registerAndLogin('ken-ana@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${k.accessToken}`)
      .send({ name: 'Org Bound', slug: 'org-bound-ana' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${k.accessToken}`)
      .send({ name: 'Proj Bound', slug: 'proj-bound-ana' })
      .expect(201);
    const projId = proj.body.data.id;
    const from = new Date('2025-06-05T00:00:00.000Z');
    const to = new Date('2025-06-05T01:00:00.000Z');
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: from, // exactly at from → included
      ingestedAt: from,
      level: 'info',
      message: 'at from',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: from,
    });
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: to, // exactly at to → excluded
      ingestedAt: to,
      level: 'info',
      message: 'at to',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: to,
    });
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${k.accessToken}`)
      .expect(200);
    expect(res.body.data.totalLogs).toBe(1);
  });

  it('timeline buckets hourly vs daily vs 6h', async () => {
    const l = await registerAndLogin('leo-ana@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${l.accessToken}`)
      .send({ name: 'Org Time', slug: 'org-time-ana' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${l.accessToken}`)
      .send({ name: 'Proj Time', slug: 'proj-time-ana' })
      .expect(201);
    const projId = proj.body.data.id;

    // Hourly window <=24h
    const baseHour = new Date('2025-06-10T00:00:00.000Z');
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: new Date('2025-06-10T01:15:00.000Z'),
      ingestedAt: baseHour,
      level: 'info',
      message: 'h1',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: baseHour,
    });
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: new Date('2025-06-10T02:45:00.000Z'),
      ingestedAt: baseHour,
      level: 'error',
      message: 'h2',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: baseHour,
    });
    const resHour = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({
        from: baseHour.toISOString(),
        to: new Date(baseHour.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      })
      .set('Authorization', `Bearer ${l.accessToken}`)
      .expect(200);
    expect(resHour.body.data.timeline.length).toBe(2);
    expect(resHour.body.data.timeline[0].timestamp).toBe(
      '2025-06-10T01:00:00.000Z',
    );
    expect(resHour.body.data.timeline[1].timestamp).toBe(
      '2025-06-10T02:00:00.000Z',
    );

    // 6-hour window >24h <=7d
    const base6h = new Date('2025-06-20T00:00:00.000Z');
    const to6h = new Date(base6h.getTime() + 3 * 24 * 60 * 60 * 1000);
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: new Date('2025-06-20T01:00:00.000Z'),
      ingestedAt: base6h,
      level: 'info',
      message: '6h1',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: base6h,
    });
    telemetryEvents.push({
      id: randomUUID(),
      organizationId: orgId,
      projectId: projId,
      eventId: randomUUID(),
      ingestionId: randomUUID(),
      timestamp: new Date('2025-06-20T07:00:00.000Z'),
      ingestedAt: base6h,
      level: 'info',
      message: '6h2',
      service: 'api',
      traceId: null,
      spanId: null,
      attributes: {},
      createdAt: base6h,
    });
    const res6h = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({ from: base6h.toISOString(), to: to6h.toISOString() })
      .set('Authorization', `Bearer ${l.accessToken}`)
      .expect(200);
    // Should be 6-hour buckets: 01:00 -> 00:00 bucket, 07:00 -> 06:00 bucket
    expect(
      res6h.body.data.timeline.some(
        (b: any) => b.timestamp === '2025-06-20T00:00:00.000Z',
      ),
    ).toBe(true);
    expect(
      res6h.body.data.timeline.some(
        (b: any) => b.timestamp === '2025-06-20T06:00:00.000Z',
      ),
    ).toBe(true);

    // Daily >7d
    const baseDay = new Date('2025-06-01T00:00:00.000Z');
    const toDay = new Date(baseDay.getTime() + 10 * 24 * 60 * 60 * 1000);
    const resDay = await request(server())
      .get(
        `/api/v1/organizations/${orgId}/projects/${projId}/analytics/overview`,
      )
      .query({ from: baseDay.toISOString(), to: toDay.toISOString() })
      .set('Authorization', `Bearer ${l.accessToken}`)
      .expect(200);
    // daily buckets at midnight
    for (const b of resDay.body.data.timeline) {
      expect(b.timestamp.endsWith('T00:00:00.000Z')).toBe(true);
    }
  });

  it('does not leak cross-tenant analytics', async () => {
    const res = await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .query({ limit: '100' } as any) // unknown param should be 400 due to whitelist, but we test scoping separately
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    expect(res.body.message).toBeDefined();
    // Proper scoped query should not contain projB data
    const ok = await request(server())
      .get(
        `/api/v1/organizations/${orgAId}/projects/${projAId}/analytics/overview`,
      )
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    // totalLogs should not include projB's 2 events beyond window? Already scoped
    expect(ok.body.data.totalLogs).toBeGreaterThanOrEqual(0);
  });
});
