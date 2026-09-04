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

describe('Organizations (e2e)', () => {
  let app: INestApplication<App>;

  // In-memory stores
  const users = new Map<string, any>();
  const usersByEmail = new Map<string, any>();
  const refreshTokens = new Map<string, any>();
  const organizations = new Map<string, any>();
  const orgBySlug = new Map<string, any>();
  const members = new Map<string, Map<string, any>>(); // orgId -> Map<userId, member>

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
      const existed = orgMembers.has(userId);
      orgMembers.delete(userId);
      return existed;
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
  ): Promise<{ userId: string; accessToken: string; refreshToken: string }> {
    await request(server())
      .post('/api/v1/auth/register')
      .send({ email, password })
      .expect(201);
    const login = await request(server())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const { accessToken, refreshToken } = login.body.data;
    const me = await request(server())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    return { userId: me.body.data.id, accessToken, refreshToken };
  }

  let alice: { userId: string; accessToken: string };
  let bob: { userId: string; accessToken: string };
  let charlie: { userId: string; accessToken: string };
  let dave: { userId: string; accessToken: string };
  let orgAId: string;
  let orgBId: string;

  it('setup users', async () => {
    alice = await registerAndLogin('alice-org@test.com');
    bob = await registerAndLogin('bob-org@test.com');
    charlie = await registerAndLogin('charlie-org@test.com');
    dave = await registerAndLogin('dave-org@test.com');
    expect(alice.userId).toBeDefined();
    expect(bob.userId).toBeDefined();
  });

  it('creates organization and maker becomes OWNER', async () => {
    const res = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A', slug: 'org-a' })
      .expect(201);

    expect(res.body.data.name).toBe('Org A');
    expect(res.body.data.slug).toBe('org-a');
    orgAId = res.body.data.id;
    expect(orgAId).toBeDefined();

    const members = await request(server())
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(members.body.data).toHaveLength(1);
    expect(members.body.data[0].userId).toBe(alice.userId);
    expect(members.body.data[0].role).toBe('OWNER');
  });

  it('rejects duplicate slug', async () => {
    await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Org A Dup', slug: 'org-a' })
      .expect(409);
  });

  it('lists organizations for current user only', async () => {
    // Bob creates Org B
    const res = await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org B', slug: 'org-b' })
      .expect(201);
    orgBId = res.body.data.id;

    const aliceList = await request(server())
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(aliceList.body.data.map((o: any) => o.id)).toContain(orgAId);
    expect(aliceList.body.data.map((o: any) => o.id)).not.toContain(orgBId);

    const bobList = await request(server())
      .get('/api/v1/organizations')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);
    expect(bobList.body.data.map((o: any) => o.id)).toContain(orgBId);
    expect(bobList.body.data.map((o: any) => o.id)).not.toContain(orgAId);
  });

  it('retrieves organization when member, forbids non-member', async () => {
    await request(server())
      .get(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);

    await request(server())
      .get(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('cross-org attack: User A cannot access Org B', async () => {
    // Alice tries to get Org B
    await request(server())
      .get(`/api/v1/organizations/${orgBId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);

    // Alice tries to patch Org B
    await request(server())
      .patch(`/api/v1/organizations/${orgBId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Hacked' })
      .expect(403);

    // Alice tries to add member to Org B
    await request(server())
      .post(`/api/v1/organizations/${orgBId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'MEMBER' })
      .expect(403);

    // Alice tries to list members of Org B
    await request(server())
      .get(`/api/v1/organizations/${orgBId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);

    // Verify Org B unchanged
    const bobGet = await request(server())
      .get(`/api/v1/organizations/${orgBId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);
    expect(bobGet.body.data.name).toBe('Org B');
  });

  it('adds member and validates duplicate', async () => {
    // Alice adds Bob as MEMBER to Org A
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: bob.userId, role: 'MEMBER' })
      .expect(201);

    // Duplicate should 409
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: bob.userId, role: 'MEMBER' })
      .expect(409);

    // Bob can now access Org A
    await request(server())
      .get(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);

    const list = await request(server())
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(200);
    expect(list.body.data).toHaveLength(2);
  });

  it('validates add member with nonexistent user', async () => {
    const fakeId = randomUUID();
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: fakeId, role: 'MEMBER' })
      .expect(404);
  });

  it('validates add member with invalid role', async () => {
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'SUPER_ADMIN' })
      .expect(400);
  });

  it('MEMBER cannot perform admin operations', async () => {
    // Bob is MEMBER in Org A
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Hacked' })
      .expect(403);

    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ userId: charlie.userId, role: 'MEMBER' })
      .expect(403);

    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${alice.userId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(403);

    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/members/${alice.userId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);
  });

  it('VIEWER cannot mutate', async () => {
    // Alice adds Charlie as VIEWER
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: charlie.userId, role: 'VIEWER' })
      .expect(201);

    await request(server())
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .send({ name: 'Viewer Hack' })
      .expect(403);

    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${charlie.accessToken}`)
      .send({ userId: dave.userId, role: 'MEMBER' })
      .expect(403);
  });

  it('ADMIN permissions', async () => {
    // Alice promotes Bob to ADMIN
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);

    // Bob (ADMIN) can update org
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ name: 'Org A Renamed' })
      .expect(200);

    // Bob can add Dave as MEMBER
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ userId: dave.userId, role: 'MEMBER' })
      .expect(201);

    // Bob cannot add OWNER
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ userId: charlie.userId, role: 'OWNER' })
      .expect(403);

    // Bob cannot promote to OWNER
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${dave.userId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ role: 'OWNER' })
      .expect(403);

    // Bob cannot demote OWNER
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${alice.userId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ role: 'MEMBER' })
      .expect(403);
  });

  it('OWNER permissions and validations', async () => {
    // Alice can change Bob back to MEMBER
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'MEMBER' })
      .expect(200);

    // Invalid org ID format — now validated as 400 before membership check (explicit validation, 403 only for valid UUIDs that are non-member)
    await request(server())
      .get('/api/v1/organizations/invalid-uuid')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(400);

    // Nonexistent org
    const fakeOrg = randomUUID();
    await request(server())
      .get(`/api/v1/organizations/${fakeOrg}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403); // not member → 403 (or 404 if we choose, but spec says 401/403)

    // Validation failure: bad slug
    await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Bad', slug: 'Bad Slug!' })
      .expect(400);

    await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: '', slug: 'valid-slug' })
      .expect(400);
  });

  it('member removal and last OWNER protection', async () => {
    // Alice removes Dave (MEMBER) - should succeed
    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/members/${dave.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(204);

    // Verify Dave cannot access anymore
    await request(server())
      .get(`/api/v1/organizations/${orgAId}`)
      .set('Authorization', `Bearer ${dave.accessToken}`)
      .expect(403);

    // Bob (MEMBER) cannot remove Alice (OWNER)
    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/members/${alice.userId}`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(403);

    // Cannot remove last OWNER
    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/members/${alice.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(403);

    // ADMIN cannot remove OWNER (already tested) but OWNER can remove ADMIN
    // First promote Bob to ADMIN again
    await request(server())
      .patch(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ role: 'ADMIN' })
      .expect(200);

    // Alice removes Bob
    await request(server())
      .delete(`/api/v1/organizations/${orgAId}/members/${bob.userId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .expect(204);

    // Re-add Bob as MEMBER for further tests if needed
    await request(server())
      .post(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ userId: bob.userId, role: 'MEMBER' })
      .expect(201);
  });

  it('unauthenticated cannot access organizations', async () => {
    await request(server()).get('/api/v1/organizations').expect(401);
    await request(server())
      .post('/api/v1/organizations')
      .send({ name: 'NoAuth', slug: 'no-auth' })
      .expect(401);
    await request(server())
      .get(`/api/v1/organizations/${orgAId}/members`)
      .expect(401);
  });

  it('ensures queries are scoped — same identifiers across orgs do not leak', async () => {
    // Create Org with same slug attempt should fail globally
    await request(server())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ name: 'Another', slug: 'org-b' })
      .expect(409);

    // Add Bob to Org B as well, ensure his Org A data not leaked via Org B queries
    await request(server())
      .post(`/api/v1/organizations/${orgBId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ userId: alice.userId, role: 'VIEWER' })
      .expect(201);

    const bobMembersA = await request(server())
      .get(`/api/v1/organizations/${orgAId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);

    const bobMembersB = await request(server())
      .get(`/api/v1/organizations/${orgBId}/members`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .expect(200);

    // Members should be scoped per org
    expect(
      bobMembersA.body.data.find((m: any) => m.userId === alice.userId),
    ).toBeDefined();
    expect(
      bobMembersB.body.data.find((m: any) => m.userId === dave.userId),
    ).toBeUndefined();
  });
});
