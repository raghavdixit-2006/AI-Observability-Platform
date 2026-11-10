import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type { Organization } from '../domain/organization.entity';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../domain/organization.repository.port';
import {
  ORGANIZATION_MEMBER_REPOSITORY,
  type OrganizationMemberRepository,
} from '../domain/organization-member.repository.port';
import { ROLE_HIERARCHY } from '../domain/organization-role';

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly orgRepo: OrganizationRepository,
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepo: OrganizationMemberRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(OrganizationsService.name);
  }

  private async assertMembership(
    organizationId: string,
    userId: string,
    requiredRole?: number,
  ): Promise<{ role: string }> {
    const membership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      userId,
    );
    if (!membership) {
      throw new ForbiddenException('Not a member of this organization');
    }
    if (
      requiredRole !== undefined &&
      (ROLE_HIERARCHY[membership.role] ?? 0) < requiredRole
    ) {
      throw new ForbiddenException('Insufficient role');
    }
    return { role: membership.role };
  }

  async create(
    userId: string,
    data: { name: string; slug: string },
  ): Promise<Organization> {
    // Check slug uniqueness globally (where deleted_at is null via DB index)
    const existing = await this.orgRepo.findBySlug(data.slug);
    if (existing) {
      throw new ConflictException('Organization slug already in use');
    }

    let organization: Organization;
    try {
      organization = await this.orgRepo.create({
        name: data.name,
        slug: data.slug,
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('duplicate') ||
          (error as unknown as { code?: string }).code === '23505')
      ) {
        throw new ConflictException('Organization slug already in use');
      }
      throw error;
    }

    // Creator becomes OWNER — transactionally, if this fails rollback org
    try {
      await this.memberRepo.create({
        organizationId: organization.id,
        userId,
        role: 'OWNER',
      });
    } catch (error) {
      // Best-effort cleanup: attempt to delete organization if member creation fails
      // Since we have no hard delete method, we try to log and rethrow; DB will remain but is soft-deletable later
      this.logger.error(
        { organizationId: organization.id, userId },
        'Failed to create OWNER membership after org creation',
      );
      throw error;
    }

    this.logger.info(
      { organizationId: organization.id, userId },
      'Organization created with OWNER',
    );

    return organization;
  }

  async get(organizationId: string, userId: string): Promise<Organization> {
    // Must verify membership before returning data (security invariant 1 & 4)
    await this.assertMembership(organizationId, userId);

    const org = await this.orgRepo.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return org;
  }

  async listForUser(
    userId: string,
    autoProvision = false,
  ): Promise<Organization[]> {
    // Enforce scope: only orgs where user is member — WHERE organization_id = authenticated org via member table
    const memberships = await this.memberRepo.findByUserId(userId);
    if (memberships.length === 0) {
      if (autoProvision) {
        const defaultOrg = await this.ensureDefaultOrganization(userId);
        return [defaultOrg];
      }
      return [];
    }
    const ids = memberships.map((m) => m.organizationId);
    const orgs = await this.orgRepo.findByIds(ids);
    if (orgs.length === 0 && autoProvision) {
      const defaultOrg = await this.ensureDefaultOrganization(userId);
      return [defaultOrg];
    }
    return orgs;
  }

  async ensureDefaultOrganization(
    userId: string,
    email?: string,
    displayName?: string,
  ): Promise<Organization> {
    const memberships = await this.memberRepo.findByUserId(userId);
    if (memberships.length > 0) {
      const existing = await this.orgRepo.findById(memberships[0].organizationId);
      if (existing) {
        return existing;
      }
    }

    const shortId = userId.replace(/-/g, '').slice(0, 8);
    const slug = `default-${shortId}`;
    const name = displayName?.trim()
      ? `${displayName.trim()}'s Organization`
      : email?.trim()
        ? `${email.split('@')[0]}'s Organization`
        : 'Default Organization';

    return this.create(userId, { name, slug });
  }

  async delete(organizationId: string, userId: string): Promise<void> {
    // Only OWNER can delete an organization (strict ownership rule)
    await this.assertMembership(organizationId, userId, ROLE_HIERARCHY.OWNER);

    const deleted = await this.orgRepo.softDelete(organizationId);
    if (!deleted) {
      throw new NotFoundException('Organization not found');
    }

    this.logger.info(
      { organizationId, userId },
      'Organization deleted by OWNER',
    );
  }

  async update(
    organizationId: string,
    userId: string,
    data: { name?: string; slug?: string },
  ): Promise<Organization> {
    // Only OWNER/ADMIN can update (hierarchy >= ADMIN)
    await this.assertMembership(organizationId, userId, ROLE_HIERARCHY.ADMIN);

    if (data.slug) {
      const existing = await this.orgRepo.findBySlug(data.slug);
      if (existing && existing.id !== organizationId) {
        throw new ConflictException('Organization slug already in use');
      }
    }

    const updated = await this.orgRepo.update(organizationId, data);
    if (!updated) {
      throw new NotFoundException('Organization not found');
    }

    this.logger.info({ organizationId, userId }, 'Organization updated');
    return updated;
  }
}
