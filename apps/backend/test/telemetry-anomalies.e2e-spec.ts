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

describe('Telemetry Anomalies (e2e) — GET /organizations/:orgId/projects/:projectId/anomalies', () => {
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
      async (projectId: string, eventId: string, organizationId: string) =>
        telemetryEvents.find(
          (e) =>
            e.projectId === projectId &&
            e.eventId === eventId &&
            e.organizationId === organizationId,
        ) ?? null,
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

  function truncateHour(d: Date): Date {
    const nd = new Date(d);
    nd.setUTCMinutes(0, 0, 0);
    return nd;
  }
  function truncateDay(d: Date): Date {
    const nd = new Date(d);
    nd.setUTCHours(0, 0, 0, 0);
    return nd;
  }
  function floor6h(d: Date): Date {
    return new Date(
      Math.floor(d.getTime() / (6 * 60 * 60 * 1000)) * (6 * 60 * 60 * 1000),
    );
  }

  const createAnalyticsRepo = () => ({
    getOverview: jest.fn(
      async (organizationId: string, projectId: string, query: any) => {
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
        for (const e of filtered)
          if (levels[e.level] !== undefined) levels[e.level] += 1;
        const errorRate =
          totalLogs === 0 ? 0 : (levels.error + levels.fatal) / totalLogs;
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
        const windowMs = to.getTime() - from.getTime();
        const DAY = 24 * 60 * 60 * 1000;
        let bucketMs: number;
        if (windowMs <= DAY) bucketMs = 60 * 60 * 1000;
        else if (windowMs <= 7 * DAY) bucketMs = 6 * 60 * 60 * 1000;
        else bucketMs = DAY;
        const buckets = new Map<
          number,
          { count: number; errorCount: number }
        >();
        for (const e of filtered) {
          let bucketStart: number;
          if (bucketMs === 60 * 60 * 1000)
            bucketStart = truncateHour(e.timestamp).getTime();
          else if (bucketMs === 6 * 60 * 60 * 1000)
            bucketStart = floor6h(e.timestamp).getTime();
          else bucketStart = truncateDay(e.timestamp).getTime();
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
        return { from, to, totalLogs, levels, errorRate, services, timeline };
      },
    ),
    getBucketStats: jest.fn(
      async (
        organizationId: string,
        projectId: string,
        from: Date,
        to: Date,
        bucketInterval: string,
      ) => {
        // Generate buckets like RPC including zeros
        let stepMs: number;
        let trunc: (d: Date) => Date;
        if (bucketInterval === '1 hour') {
          stepMs = 60 * 60 * 1000;
          trunc = truncateHour;
        } else if (bucketInterval === '6 hour') {
          stepMs = 6 * 60 * 60 * 1000;
          trunc = floor6h;
        } else {
          stepMs = 24 * 60 * 60 * 1000;
          trunc = truncateDay;
        }
        const truncFrom = trunc(from);
        const truncTo = trunc(new Date(to.getTime() - 1));
        const buckets: Date[] = [];
        for (let t = truncFrom.getTime(); t <= truncTo.getTime(); t += stepMs)
          buckets.push(new Date(t));
        // If window is empty or trunc logic yields no bucket but still within window, ensure at least one?
        // Aggregate
        const result: Array<{
          bucket: Date;
          total: number;
          errorTotal: number;
        }> = [];
        for (const b of buckets) {
          // Count events whose bucket trunc == b and timestamp in [from,to)
          let total = 0;
          let errorTotal = 0;
          for (const e of telemetryEvents) {
            if (
              e.organizationId !== organizationId ||
              e.projectId !== projectId
            )
              continue;
            if (e.timestamp < from || e.timestamp >= to) continue;
            const eb = trunc(e.timestamp).getTime();
            if (eb !== b.getTime()) continue;
            total += 1;
            if (e.level === 'error' || e.level === 'fatal') errorTotal += 1;
          }
          result.push({ bucket: b, total, errorTotal });
        }
        return result;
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
    alice = await registerAndLogin('alice-anomaly@test.com');
    bob = await registerAndLogin('bob-anomaly@test.com');
    const orgA = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A Anom', slug: 'org-a-anom' })
      .expect(201);
    orgAId = orgA.body.data.id;
    const orgB = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B Anom', slug: 'org-b-anom' })
      .expect(201);
    orgBId = orgB.body.data.id;
    const projA = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Proj A Anom', slug: 'proj-a-anom' })
      .expect(201);
    projAId = projA.body.data.id;
    const projB = await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Proj B Anom', slug: 'proj-b-anom' })
      .expect(201);
    projBId = projB.body.data.id;

    // Seed baseline + requested data for default window tests
    // For default anomaly tests, we seed some baseline-like data around now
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
        message: 'hello',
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
    // Seed projA with some baseline volume (10 per hour for 7 days would be many, but we seed 5 now)
    create(projAId, orgAId, { level: 'info', service: 'api' });
    create(projAId, orgAId, { level: 'error', service: 'api' });
    create(projBId, orgBId, { level: 'error', service: 'api' });
  });

  it('successful anomaly query default window', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.data.from).toBeDefined();
    expect(res.body.data.to).toBeDefined();
    expect(res.body.data.bucketSize).toMatch(/1h|6h|1d/);
    expect(Array.isArray(res.body.data.anomalies)).toBe(true);
  });

  it('default time range', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const from = new Date(res.body.data.from).getTime();
    const to = new Date(res.body.data.to).getTime();
    expect(to - from).toBe(24 * 60 * 60 * 1000);
  });

  it('explicit from/to', async () => {
    const from = '2025-01-01T00:00:00.000Z';
    const to = '2025-01-02T00:00:00.000Z';
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({ from, to })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.data.from).toBe(from);
    expect(res.body.data.to).toBe(to);
    expect(res.body.data.bucketSize).toBe('1h');
  });

  it('validation failures', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({ from: 'not-a-date' })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({
        from: '2025-01-02T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-02-15T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({
        from: '2025-01-01T00:00:00.000Z',
        to: '2025-01-01T00:00:00.000Z',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({ unknown: 'param' } as any)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('all role levels can read', async () => {
    const charlie = await registerAndLogin('charlie-anom@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'ADMIN' })
      .expect(201);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .expect(200);
    const dave = await registerAndLogin('dave-anom@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: dave.userId, role: 'MEMBER' })
      .expect(201);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${dave.accessToken}`)
      .expect(200);
    const eve = await registerAndLogin('eve-anom@test.com');
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: eve.userId, role: 'VIEWER' })
      .expect(201);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${eve.accessToken}`)
      .expect(200);
  });

  it('unauthenticated 401', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .expect(401);
  });

  it('cross-org denial', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projBId}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('wrong project/org combination', async () => {
    const fake = randomUUID();
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${fake}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
  });

  it('malformed UUID 400', async () => {
    await request(server())
      .get(`/api/v1/organizations/invalid-uuid/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/invalid-uuid/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);
  });

  it('response envelope and shape', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('from');
    expect(res.body.data).toHaveProperty('to');
    expect(res.body.data).toHaveProperty('bucketSize');
    expect(res.body.data).toHaveProperty('anomalies');
    if (res.body.data.anomalies.length > 0) {
      const a = res.body.data.anomalies[0];
      expect(a).toHaveProperty('anomalyId');
      expect(a).toHaveProperty('timestamp');
      expect(a).toHaveProperty('metric');
      expect(['log_volume', 'error_rate']).toContain(a.metric);
      expect(a).toHaveProperty('value');
      expect(a).toHaveProperty('baselineMean');
      expect(a).toHaveProperty('baselineStdDev');
      expect(a).toHaveProperty('zScore');
      expect(['spike', 'drop']).toContain(a.direction);
      expect(['medium', 'high', 'critical']).toContain(a.severity);
      expect(a).toHaveProperty('reason');
    }
  });

  it('no telemetry returns empty', async () => {
    const frank = await registerAndLogin('frank-anom@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${frank.accessToken}`)
      .send({ name: 'Org Empty Anom', slug: 'org-empty-anom' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${frank.accessToken}`)
      .send({ name: 'Proj Empty', slug: 'proj-empty-anom' })
      .expect(201);
    const projId = proj.body.data.id;
    const from = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const to = new Date().toISOString();
    const res = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({ from, to })
      .set('Authorization', `Bearer ${frank.accessToken}`)
      .expect(200);
    expect(res.body.data.anomalies).toEqual([]);
  });

  it('volume spike detected', async () => {
    const grace = await registerAndLogin('grace-anom@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .send({ name: 'Org Spike', slug: 'org-spike-anom' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .send({ name: 'Proj Spike', slug: 'proj-spike-anom' })
      .expect(201);
    const projId = proj.body.data.id;
    const baselineFrom = new Date('2025-02-01T00:00:00.000Z');
    // Seed baseline: 7 days hourly 10 per bucket (168 buckets)
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const bucket = new Date(
          baselineFrom.getTime() + (d * 24 + h) * 60 * 60 * 1000,
        );
        for (let i = 0; i < 10; i++) {
          telemetryEvents.push({
            id: randomUUID(),
            organizationId: orgId,
            projectId: projId,
            eventId: randomUUID(),
            ingestionId: randomUUID(),
            timestamp: new Date(bucket.getTime() + 1000),
            ingestedAt: bucket,
            level: 'info',
            message: 'x',
            service: 'api',
            traceId: null,
            spanId: null,
            attributes: {},
            createdAt: bucket,
          });
        }
      }
    }
    const from = new Date('2025-02-08T00:00:00.000Z');
    const to = new Date('2025-02-08T01:00:00.000Z');
    // spike bucket: 100 events
    for (let i = 0; i < 100; i++)
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: orgId,
        projectId: projId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(from.getTime() + 100),
        ingestedAt: from,
        level: 'info',
        message: 'spike',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: from,
      });
    const res = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${grace.accessToken}`)
      .expect(200);
    expect(res.body.data.bucketSize).toBe('1h');
    const vols = res.body.data.anomalies.filter(
      (a: any) => a.metric === 'log_volume',
    );
    expect(vols.length).toBeGreaterThan(0);
    expect(vols[0].direction).toBe('spike');
    expect(vols[0].value).toBe(100);
    expect(vols[0].baselineMean).toBeCloseTo(10, 1);
  });

  it('error rate spike', async () => {
    const heidi = await registerAndLogin('heidi-anom@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${heidi.accessToken}`)
      .send({ name: 'Org Err Spike', slug: 'org-err-spike-anom' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${heidi.accessToken}`)
      .send({ name: 'Proj Err Spike', slug: 'proj-err-spike-anom' })
      .expect(201);
    const projId = proj.body.data.id;
    const baselineFrom = new Date('2025-03-01T00:00:00.000Z');
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const bucket = new Date(
          baselineFrom.getTime() + (d * 24 + h) * 60 * 60 * 1000,
        );
        for (let i = 0; i < 10; i++)
          telemetryEvents.push({
            id: randomUUID(),
            organizationId: orgId,
            projectId: projId,
            eventId: randomUUID(),
            ingestionId: randomUUID(),
            timestamp: new Date(bucket.getTime() + 100),
            ingestedAt: bucket,
            level: 'info',
            message: 'x',
            service: 'api',
            traceId: null,
            spanId: null,
            attributes: {},
            createdAt: bucket,
          });
      }
    }
    const from = new Date('2025-03-08T00:00:00.000Z');
    const to = new Date('2025-03-08T01:00:00.000Z');
    for (let i = 0; i < 10; i++)
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: orgId,
        projectId: projId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(from.getTime() + 100),
        ingestedAt: from,
        level: i < 8 ? 'error' : 'info',
        message: 'x',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: from,
      });
    const res = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${heidi.accessToken}`)
      .expect(200);
    const errs = res.body.data.anomalies.filter(
      (a: any) => a.metric === 'error_rate',
    );
    expect(errs.length).toBeGreaterThan(0);
    expect(errs[0].direction).toBe('spike');
    expect(errs[0].value).toBeCloseTo(0.8, 1);
  });

  it('deterministic anomalyId', async () => {
    const ivan = await registerAndLogin('ivan-anom@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ivan.accessToken}`)
      .send({ name: 'Org Det', slug: 'org-det-anom' })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${ivan.accessToken}`)
      .send({ name: 'Proj Det', slug: 'proj-det-anom' })
      .expect(201);
    const projId = proj.body.data.id;
    const baselineFrom = new Date('2025-04-01T00:00:00.000Z');
    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const bucket = new Date(
          baselineFrom.getTime() + (d * 24 + h) * 60 * 60 * 1000,
        );
        for (let i = 0; i < 10; i++)
          telemetryEvents.push({
            id: randomUUID(),
            organizationId: orgId,
            projectId: projId,
            eventId: randomUUID(),
            ingestionId: randomUUID(),
            timestamp: new Date(bucket.getTime() + 100),
            ingestedAt: bucket,
            level: 'info',
            message: 'x',
            service: 'api',
            traceId: null,
            spanId: null,
            attributes: {},
            createdAt: bucket,
          });
      }
    }
    const from = new Date('2025-04-08T00:00:00.000Z');
    const to = new Date('2025-04-08T01:00:00.000Z');
    for (let i = 0; i < 100; i++)
      telemetryEvents.push({
        id: randomUUID(),
        organizationId: orgId,
        projectId: projId,
        eventId: randomUUID(),
        ingestionId: randomUUID(),
        timestamp: new Date(from.getTime() + 100),
        ingestedAt: from,
        level: 'info',
        message: 'x',
        service: 'api',
        traceId: null,
        spanId: null,
        attributes: {},
        createdAt: from,
      });
    const res1 = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${ivan.accessToken}`)
      .expect(200);
    const res2 = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${ivan.accessToken}`)
      .expect(200);
    expect(res1.body.data.anomalies[0].anomalyId).toBe(
      res2.body.data.anomalies[0].anomalyId,
    );
  });

  it('metric filter', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({
        from: '2025-02-08T00:00:00.000Z',
        to: '2025-02-08T01:00:00.000Z',
        metric: 'log_volume',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      res.body.data.items.every((a: any) => a.metric === 'log_volume'),
    ).toBe(true);
  });

  it('severity and direction filters', async () => {
    const res = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({
        from: '2025-02-08T00:00:00.000Z',
        to: '2025-02-08T01:00:00.000Z',
        severity: 'critical',
        direction: 'spike',
      })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      res.body.data.items.every(
        (a: any) => a.severity === 'critical' && a.direction === 'spike',
      ),
    ).toBe(true);
  });

  it('limit and cursor pagination', async () => {
    const joe = await registerAndLogin('joe-anom@test.com');
    const org = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${joe.accessToken}`)
      .send({ name: 'Org Page', slug: 'org-page-' + randomUUID().slice(0, 8) })
      .expect(201);
    const orgId = org.body.data.id;
    const proj = await request(server())
      .post(`/api/v1/organizations/${orgId}/projects`)
      .set('Authorization', `Bearer ${joe.accessToken}`)
      .send({
        name: 'Proj Page',
        slug: 'proj-page-' + randomUUID().slice(0, 8),
      })
      .expect(201);
    const projId = proj.body.data.id;
    const base = new Date('2025-05-01T00:00:00.000Z');
    // Create 3 distinct hourly buckets with spikes
    for (let h = 0; h < 3; h++) {
      const bucket = new Date(base.getTime() + h * 60 * 60 * 1000);
      // baseline 7 days for each would be heavy, but we can directly insert anomalies via repository mock
      // Directly insert anomalies for pagination test
      const anomalyId = randomUUID()
        .replace(/-/g, '')
        .slice(0, 64)
        .padEnd(64, 'a');
      anomalies.push({
        id: randomUUID(),
        organizationId: orgId,
        projectId: projId,
        anomalyId,
        timestamp: bucket,
        metric: 'log_volume',
        value: 100,
        baselineMean: 10,
        baselineStdDev: 0,
        zScore: 10,
        direction: 'spike',
        severity: 'critical',
        reason: 'r',
        createdAt: new Date(),
      });
    }
    const res1 = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 3 * 60 * 60 * 1000).toISOString(),
        limit: 1,
      })
      .set('Authorization', `Bearer ${joe.accessToken}`)
      .expect(200);
    expect(res1.body.data.items).toHaveLength(1);
    expect(res1.body.data.nextCursor).toBeTruthy();
    const res2 = await request(server())
      .get(`/api/v1/organizations/${orgId}/projects/${projId}/anomalies`)
      .query({
        from: base.toISOString(),
        to: new Date(base.getTime() + 3 * 60 * 60 * 1000).toISOString(),
        limit: 1,
        cursor: res1.body.data.nextCursor,
      })
      .set('Authorization', `Bearer ${joe.accessToken}`)
      .expect(200);
    expect(res2.body.data.items).toHaveLength(1);
    expect(res2.body.data.items[0].anomalyId).not.toBe(
      res1.body.data.items[0].anomalyId,
    );
  });

  it('idempotent persistence', async () => {
    const from = new Date('2025-02-08T00:00:00.000Z');
    const to = new Date('2025-02-08T01:00:00.000Z');
    const res1 = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const count1 = res1.body.data.items.length;
    const res2 = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projAId}/anomalies`)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(res2.body.data.items.length).toBe(count1);
    // Ensure no duplicate rows in DB mock
    const filtered = anomalies.filter(
      (a) => a.projectId === projAId && a.timestamp >= from && a.timestamp < to,
    );
    const ids = filtered.map((a) => a.anomalyId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
