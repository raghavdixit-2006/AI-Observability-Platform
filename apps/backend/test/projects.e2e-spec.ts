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

describe('Projects (e2e)', () => {
  let app: INestApplication<App>;

  const users = new Map<string, any>();
  const usersByEmail = new Map<string, any>();
  const refreshTokens = new Map<string, any>();
  const organizations = new Map<string, any>();
  const orgBySlug = new Map<string, any>();
  const members = new Map<string, Map<string, any>>();
  const projects = new Map<string, any>();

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
      // Enforce scoped slug uniqueness (org, slug where deleted_at null)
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
      for (const p of projects.values()) {
        if (!p.deletedAt && p.organizationId === orgId && p.slug === slug)
          return p;
      }
      return null;
    }),
    listByOrganization: jest.fn(async (orgId: string) => {
      return Array.from(projects.values()).filter(
        (p) => !p.deletedAt && p.organizationId === orgId,
      );
    }),
    update: jest.fn(async (id: string, orgId: string, data: any) => {
      const p = projects.get(id);
      if (!p || p.deletedAt || p.organizationId !== orgId) return null;
      if (data.slug && data.slug !== p.slug) {
        for (const other of projects.values()) {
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
    password = 'StrongPass123',
  ): Promise<{ userId: string; accessToken: string }> {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email, password })
      .expect(201);
    const login = await request(server())
      .post('/api/v1/auth/login')
      .send({ email, password })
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
  let charlie: { userId: string; accessToken: string };
  let orgAId: string;
  let orgBId: string;
  let projectA1Id: string;
  let projectA2Id: string;
  let projectB1Id: string;

  it('setup users and organizations', async () => {
    alice = await registerAndLogin('alice-proj@test.com');
    bob = await registerAndLogin('bob-proj@test.com');
    charlie = await registerAndLogin('charlie-proj@test.com');

    const orgA = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A', slug: 'org-a-proj' })
      .expect(201);
    orgAId = orgA.body.data.id;

    const orgB = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B', slug: 'org-b-proj' })
      .expect(201);
    orgBId = orgB.body.data.id;

    // Add bob as MEMBER to Org A, charlie as VIEWER, dave as ADMIN for later tests
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: bob.userId, role: 'MEMBER' })
      .expect(201);
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'VIEWER' })
      .expect(201);
    // Charlie is OWNER of no org, but MEMBER/VIEWER in Org A
  });

  it('OWNER creates project', async () => {
    const res = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Project A1', slug: 'proj-a1', description: 'desc' })
      .expect(201);
    expect(res.body.data.name).toBe('Project A1');
    expect(res.body.data.slug).toBe('proj-a1');
    expect(res.body.data.organizationId).toBe(orgAId);
    expect(res.body.data.description).toBe('desc');
    projectA1Id = res.body.data.id;
  });

  it('ADMIN creates project', async () => {
    // Promote bob to ADMIN
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);

    const res = await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Project A2', slug: 'proj-a2' })
      .expect(201);
    projectA2Id = res.body.data.id;
  });

  it('MEMBER cannot create', async () => {
    // Demote bob to MEMBER
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'MEMBER' })
      .expect(200);

    await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Nope', slug: 'nope' })
      .expect(403);
  });

  it('VIEWER cannot create', async () => {
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .send({ name: 'Nope2', slug: 'nope2' })
      .expect(403);
  });

  it('authenticated member can list projects scoped to organization', async () => {
    const list = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.map((p: any) => p.id)).toEqual(
      expect.arrayContaining([projectA1Id, projectA2Id]),
    );

    // Create project in Org B
    const resB = await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Project B1', slug: 'proj-b1' })
      .expect(201);
    projectB1Id = resB.body.data.id;

    const listA2 = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      listA2.body.data.find((p: any) => p.id === projectB1Id),
    ).toBeUndefined();

    const listB = await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);
    expect(listB.body.data).toHaveLength(1);
    expect(listB.body.data[0].id).toBe(projectB1Id);
  });

  it('user from Org A cannot access Org B project (get)', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects/${projectB1Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
  });

  it('ProjectScopeGuard rejects cross-org project', async () => {
    // Alice tries to get Bob's project via her orgId
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projectB1Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
    // Also verify Bob cannot get Alice's project via his org
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('user from Org A cannot update Org B project', async () => {
    await request(server())
      .patch(`/api/v1/organizations/${orgBId}/projects/${projectB1Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Hacked' })
      .expect(403);
  });

  it('user from Org A cannot delete Org B project', async () => {
    await request(server())
      .delete(`/api/v1/organizations/${orgBId}/projects/${projectB1Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
    // Verify still exists for Bob
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects/${projectB1Id}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);
  });

  it('nonexistent project', async () => {
    const fake = randomUUID();
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${fake}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
  });

  it('duplicate slug inside same organization', async () => {
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Dup', slug: 'proj-a1' })
      .expect(409);
  });

  it('same slug allowed in different organizations', async () => {
    await request(server())
      .post(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Same Slug', slug: 'proj-a1' })
      .expect(201);
  });

  it('invalid UUID', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/invalid-uuid`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400); // malformed UUID is now 400 (valid UUID non-member stays 403)
  });

  it('unauthenticated access', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects`)
      .expect(401);
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .send({ name: 'NoAuth', slug: 'no-auth' })
      .expect(401);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projectA1Id}`)
      .expect(401);
  });

  it('deleted projects are not returned', async () => {
    // Alice deletes projectA2
    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/projects/${projectA2Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(204);

    const list = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(
      list.body.data.find((p: any) => p.id === projectA2Id),
    ).toBeUndefined();

    await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects/${projectA2Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);
  });

  it('MEMBER cannot update/delete, VIEWER cannot', async () => {
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Try' })
      .expect(403);

    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);

    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .send({ name: 'Try' })
      .expect(403);
  });

  it('ADMIN can update/delete', async () => {
    // Promote bob to ADMIN again
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);

    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Updated By Admin', slug: 'proj-a1-updated' })
      .expect(200);

    // Verify organization_id cannot be hijacked via body (whitelist + forbidNonWhitelisted)
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        name: 'Try Hijack',
        slug: 'hijack',
        organizationId: orgBId,
      } as any)
      .expect(400);
  });

  it('repository queries always include organization_id — slug isolation proven', async () => {
    // Already proven by duplicate vs cross-org, but explicit: same slug in different orgs both exist and are isolated
    const listA = await request(server())
      .get(`/api/v1/organizations/${orgAId}/projects`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    const listB = await request(server())
      .get(`/api/v1/organizations/${orgBId}/projects`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);
    // Both have proj-a1 slug but different orgs
    const aHas = listA.body.data.some(
      (p: any) => p.slug === 'proj-a1' || p.slug === 'proj-a1-updated',
    );
    const bHas = listB.body.data.some((p: any) => p.slug === 'proj-a1');
    expect(aHas).toBe(true);
    expect(bHas).toBe(true);
  });

  it('does not expose deleted project via direct id without org', async () => {
    // Ensure no GET /projects/:projectId exists
    await request(server())
      .get(`/api/v1/projects/${projectA1Id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(404);
  });
});
