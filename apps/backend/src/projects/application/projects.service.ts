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
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../organizations/domain/organization.repository.port';
import {
  ROLE_HIERARCHY,
  type OrganizationRole,
} from '../../organizations/domain/organization-role';
import type { Project } from '../domain/project.entity';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../domain/project.repository.port';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projectRepo: ProjectRepository,
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly orgRepo: OrganizationRepository,
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepo: OrganizationMemberRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(ProjectsService.name);
  }

  private async assertOrgMembership(
    organizationId: string,
    userId: string,
    minRole?: OrganizationRole,
  ): Promise<{ role: OrganizationRole }> {
    const membership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      userId,
    );
    if (!membership) {
      throw new ForbiddenException('Not a member of this organization');
    }
    if (minRole) {
      const required = ROLE_HIERARCHY[minRole];
      const actual = ROLE_HIERARCHY[membership.role];
      if (actual < required) {
        throw new ForbiddenException('Insufficient role');
      }
    }
    return { role: membership.role };
  }

  private async ensureOrganizationExists(
    organizationId: string,
  ): Promise<void> {
    const org = await this.orgRepo.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
  }

  async create(
    organizationId: string,
    userId: string,
    data: { name: string; slug: string; description?: string | null },
  ): Promise<Project> {
    // Must be member and at least ADMIN for creation (OWNER/ADMIN only per prompt)
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');
    await this.ensureOrganizationExists(organizationId);

    // Enforce explicit organization_id scope: check duplicate slug within same org
    const existing = await this.projectRepo.findBySlugAndOrganization(
      data.slug,
      organizationId,
    );
    if (existing) {
      throw new ConflictException(
        'Project slug already in use in this organization',
      );
    }

    try {
      const project = await this.projectRepo.create({
        organizationId,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        createdBy: userId,
      });
      this.logger.info(
        { organizationId, projectId: project.id, userId },
        'Project created',
      );
      return project;
    } catch (error: unknown) {
      const err = error as { message?: string; code?: string };
      if (
        err?.code === '23505' ||
        (typeof err?.message === 'string' &&
          (err.message.includes('duplicate') ||
            err.message.includes('already exists') ||
            err.message.includes('unique constraint') ||
            err.message.includes('projects_org_slug_unique')))
      ) {
        throw new ConflictException(
          'Project slug already in use in this organization',
        );
      }
      throw error;
    }
  }

  async list(organizationId: string, userId: string): Promise<Project[]> {
    // Any member can list (VIEWER+)
    await this.assertOrgMembership(organizationId, userId);
    await this.ensureOrganizationExists(organizationId);
    // Hard invariant: repository filters by organization_id
    return this.projectRepo.listByOrganization(organizationId);
  }

  async get(
    organizationId: string,
    projectId: string,
    userId: string,
  ): Promise<Project> {
    await this.assertOrgMembership(organizationId, userId);
    // Hard invariant: BOTH ids in WHERE — prevents IDOR
    const project = await this.projectRepo.findByIdAndOrganization(
      projectId,
      organizationId,
    );
    if (!project) {
      // Do not leak whether project exists in another org → 403 via Forbidden if not member already checked,
      // but if member and not found, treat as 403 for cross-org, 404 for same-org not found?
      // Spec says 403 without leaking; we use 403 for cross-org already via membership, here use NotFound vs Forbidden:
      // To avoid leaking existence across tenants, return Forbidden when scoped lookup fails.
      // However for UX within same org, NotFound is clearer. We return NotFound but guard already ensures cross-org is 403 earlier;
      // For direct get, if scoped query returns null, it could be not found OR cross-org. To avoid oracle, throw Forbidden.
      throw new ForbiddenException('Project not found in this organization');
    }
    return project;
  }

  async update(
    organizationId: string,
    projectId: string,
    userId: string,
    data: {
      name?: string;
      slug?: string;
      description?: string | null;
      status?: string;
    },
  ): Promise<Project> {
    // Only OWNER/ADMIN can update destructive/admin ops
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');

    if (data.slug) {
      const existing = await this.projectRepo.findBySlugAndOrganization(
        data.slug,
        organizationId,
      );
      if (existing && existing.id !== projectId) {
        throw new ConflictException(
          'Project slug already in use in this organization',
        );
      }
    }

    const updated = await this.projectRepo.update(
      projectId,
      organizationId,
      data as never,
    );
    if (!updated) {
      throw new ForbiddenException('Project not found in this organization');
    }

    this.logger.info({ organizationId, projectId, userId }, 'Project updated');
    return updated;
  }

  async delete(
    organizationId: string,
    projectId: string,
    userId: string,
  ): Promise<void> {
    await this.assertOrgMembership(organizationId, userId, 'ADMIN');

    const deleted = await this.projectRepo.softDelete(
      projectId,
      organizationId,
    );
    if (!deleted) {
      throw new ForbiddenException('Project not found in this organization');
    }

    this.logger.info(
      { organizationId, projectId, userId },
      'Project soft-deleted',
    );
  }
}
