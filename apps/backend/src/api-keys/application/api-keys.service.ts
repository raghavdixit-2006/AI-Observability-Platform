import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  ORGANIZATION_MEMBER_REPOSITORY,
  type OrganizationMemberRepository,
} from '../../organizations/domain/organization-member.repository.port';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../projects/domain/project.repository.port';
import { ROLE_HIERARCHY } from '../../organizations/domain/organization-role';
import type { ApiKey } from '../domain/api-key.entity';
import {
  API_KEY_REPOSITORY,
  type ApiKeyRepository,
} from '../domain/api-key.repository.port';
import { ApiKeyGenerator } from '../infrastructure/api-key-generator';

@Injectable()
export class ApiKeysService {
  constructor(
    @Inject(API_KEY_REPOSITORY)
    private readonly apiKeyRepo: ApiKeyRepository,
    @Inject(PROJECT_REPOSITORY)
    private readonly projectRepo: ProjectRepository,
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepo: OrganizationMemberRepository,
    private readonly generator: ApiKeyGenerator,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(ApiKeysService.name);
  }

  private async assertOrgMembership(
    organizationId: string,
    userId: string,
    minRole: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER' = 'VIEWER',
  ) {
    const membership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      userId,
    );
    if (!membership) {
      throw new ForbiddenException('Not a member of this organization');
    }
    const required = ROLE_HIERARCHY[minRole];
    const actual = ROLE_HIERARCHY[membership.role];
    if (actual < required) {
      throw new ForbiddenException('Insufficient role');
    }
    return membership;
  }

  private async assertProjectInOrg(projectId: string, organizationId: string) {
    const project = await this.projectRepo.findByIdAndOrganization(
      projectId,
      organizationId,
    );
    if (!project) {
      throw new ForbiddenException('Project not found in this organization');
    }
    return project;
  }

  async create(
    organizationId: string,
    projectId: string,
    userId: string,
    data: { name: string; expiresAt?: string | null },
  ): Promise<{ apiKey: ApiKey; rawKey: string }> {
    // Only OWNER/ADMIN can create API keys
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');
    await this.assertProjectInOrg(projectId, organizationId);

    let expiresAt: Date | null = null;
    if (data.expiresAt) {
      expiresAt = new Date(data.expiresAt);
      if (Number.isNaN(expiresAt.getTime())) {
        throw new ConflictException('Invalid expiresAt');
      }
      if (expiresAt.getTime() <= Date.now()) {
        throw new ConflictException('expiresAt must be in the future');
      }
    }

    const { rawKey, prefix, keyHash } = this.generator.generate();

    try {
      const apiKey = await this.apiKeyRepo.create({
        projectId,
        organizationId,
        prefix,
        keyHash,
        name: data.name,
        expiresAt,
        createdBy: userId,
      });

      this.logger.info(
        { apiKeyId: apiKey.id, projectId, organizationId, prefix },
        'API key created',
      );

      return { apiKey, rawKey };
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('duplicate') ||
          (error as unknown as { code?: string }).code === '23505')
      ) {
        // Extremely rare prefix collision — retry once would be ideal, but for now conflict
        throw new ConflictException('Prefix collision, retry');
      }
      throw error;
    }
  }

  async list(
    organizationId: string,
    projectId: string,
    userId: string,
  ): Promise<ApiKey[]> {
    // Any member can list (VIEWER+)
    await this.assertOrgMembership(organizationId, userId, 'VIEWER');
    await this.assertProjectInOrg(projectId, organizationId);
    return this.apiKeyRepo.listByProject(projectId, organizationId);
  }

  async revoke(
    organizationId: string,
    projectId: string,
    apiKeyId: string,
    userId: string,
  ): Promise<void> {
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');
    await this.assertProjectInOrg(projectId, organizationId);

    const revoked = await this.apiKeyRepo.revoke(
      apiKeyId,
      projectId,
      organizationId,
    );
    if (!revoked) {
      throw new NotFoundException('API key not found');
    }

    this.logger.info(
      { apiKeyId, projectId, organizationId, userId },
      'API key revoked',
    );
  }

  async rotate(
    organizationId: string,
    projectId: string,
    apiKeyId: string,
    userId: string,
  ): Promise<{ apiKey: ApiKey; rawKey: string }> {
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');
    await this.assertProjectInOrg(projectId, organizationId);

    const existing = await this.apiKeyRepo.findByIdAndProject(
      apiKeyId,
      projectId,
      organizationId,
    );
    if (!existing) {
      throw new NotFoundException('API key not found');
    }
    if (existing.revokedAt) {
      throw new ConflictException('Cannot rotate revoked key');
    }

    // Generate new key with same name/expiry
    const { rawKey, prefix, keyHash } = this.generator.generate();

    // Create new
    const newKey = await this.apiKeyRepo.create({
      projectId,
      organizationId,
      prefix,
      keyHash,
      name: existing.name,
      expiresAt: existing.expiresAt,
      createdBy: userId,
    });

    // Revoke old
    await this.apiKeyRepo.revoke(apiKeyId, projectId, organizationId);

    this.logger.info(
      {
        oldApiKeyId: apiKeyId,
        newApiKeyId: newKey.id,
        projectId,
        organizationId,
      },
      'API key rotated',
    );

    return { apiKey: newKey, rawKey };
  }

  /** For ApiKeyGuard: validate raw key and return apiKey or throw */
  async validateRawKey(rawKey: string): Promise<ApiKey> {
    const prefix = this.generator.extractPrefix(rawKey);
    if (!prefix) {
      throw new ForbiddenException('Invalid API key');
    }

    const apiKey = await this.apiKeyRepo.findByPrefix(prefix);
    if (!apiKey) {
      throw new ForbiddenException('Invalid API key');
    }

    // Check revoked
    if (apiKey.revokedAt) {
      throw new ForbiddenException('API key revoked');
    }

    // Check expiry
    if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenException('API key expired');
    }

    const secret = this.generator.extractSecret(rawKey);
    if (!secret) {
      throw new ForbiddenException('Invalid API key');
    }

    const ok = this.generator.verify(rawKey, apiKey.keyHash);
    if (!ok) {
      throw new ForbiddenException('Invalid API key');
    }

    // Fire-and-forget last_used tracking (debounced at repo level ideally)
    // Don't await to avoid latency on ingestion path
    void this.apiKeyRepo.updateLastUsed(apiKey.id).catch(() => {});

    return apiKey;
  }
}
