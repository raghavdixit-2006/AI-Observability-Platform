import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  USER_REPOSITORY,
  type UserRepository,
} from '../../users/domain/user.repository.port';
import type { OrganizationMember } from '../domain/organization-member.entity';
import {
  ORGANIZATION_MEMBER_REPOSITORY,
  type OrganizationMemberRepository,
} from '../domain/organization-member.repository.port';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../domain/organization.repository.port';
import {
  ROLE_HIERARCHY,
  type OrganizationRole,
  canManageMembers,
} from '../domain/organization-role';

@Injectable()
export class OrganizationMembersService {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly orgRepo: OrganizationRepository,
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepo: OrganizationMemberRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(OrganizationMembersService.name);
  }

  private async assertMembership(
    organizationId: string,
    userId: string,
    minRole?: OrganizationRole,
  ): Promise<OrganizationMember> {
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
    return membership;
  }

  private async ensureOrganizationExists(
    organizationId: string,
  ): Promise<void> {
    const org = await this.orgRepo.findById(organizationId);
    if (!org) {
      throw new NotFoundException('Organization not found');
    }
  }

  async list(
    organizationId: string,
    actorUserId: string,
  ): Promise<OrganizationMember[]> {
    // Security invariant: must be member to list (VIEWER+)
    await this.assertMembership(organizationId, actorUserId);
    // Enforce explicit organization_id scope
    return this.memberRepo.findByOrganizationId(organizationId);
  }

  async add(
    organizationId: string,
    actorUserId: string,
    data: { userId: string; role: OrganizationRole },
  ): Promise<OrganizationMember> {
    // Only OWNER/ADMIN can add (ADMIN limited)
    const actorMembership = await this.assertMembership(
      organizationId,
      actorUserId,
      'ADMIN',
    );

    // Verify organization exists (defense, though membership implies it)
    await this.ensureOrganizationExists(organizationId);

    // Role validation: ADMIN cannot add OWNER
    if (
      actorMembership.role === 'ADMIN' &&
      (data.role === 'OWNER' || data.role === 'ADMIN')
    ) {
      throw new ForbiddenException(
        'Admins cannot add members with OWNER or ADMIN role',
      );
    }

    // Verify user exists
    const targetUser = await this.userRepo.findById(data.userId);
    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    // Check duplicate membership
    const existing = await this.memberRepo.findByOrgAndUser(
      organizationId,
      data.userId,
    );
    if (existing) {
      throw new ConflictException('User is already a member');
    }

    // Enforce organization scope explicitly in create
    const member = await this.memberRepo.create({
      organizationId,
      userId: data.userId,
      role: data.role,
    });

    this.logger.info(
      {
        organizationId,
        actorUserId,
        targetUserId: data.userId,
        role: data.role,
      },
      'Member added',
    );

    return member;
  }

  async changeRole(
    organizationId: string,
    actorUserId: string,
    targetUserId: string,
    newRole: OrganizationRole,
  ): Promise<OrganizationMember> {
    const actorMembership = await this.assertMembership(
      organizationId,
      actorUserId,
      'ADMIN',
    );

    const targetMembership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      targetUserId,
    );
    if (!targetMembership) {
      throw new NotFoundException('Member not found');
    }

    // Cannot change own role to escalate beyond current? Allow self-demote but not self-promote beyond?
    // Rule: use canManageMembers helper
    if (
      !canManageMembers(actorMembership.role, targetMembership.role, newRole)
    ) {
      throw new ForbiddenException('Not authorized to change this member role');
    }

    // Prevent removing last OWNER
    if (targetMembership.role === 'OWNER' && newRole !== 'OWNER') {
      const members =
        await this.memberRepo.findByOrganizationId(organizationId);
      const ownerCount = members.filter((m) => m.role === 'OWNER').length;
      if (ownerCount <= 1) {
        throw new ForbiddenException('Cannot demote last OWNER');
      }
    }

    const updated = await this.memberRepo.updateRole(
      organizationId,
      targetUserId,
      newRole,
    );
    if (!updated) {
      throw new NotFoundException('Member not found');
    }

    this.logger.info(
      {
        organizationId,
        actorUserId,
        targetUserId,
        newRole,
      },
      'Member role changed',
    );

    return updated;
  }

  async remove(
    organizationId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    const actorMembership = await this.assertMembership(
      organizationId,
      actorUserId,
    );

    const isSelf = actorUserId === targetUserId;

    const targetMembership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      targetUserId,
    );
    if (!targetMembership) {
      throw new NotFoundException('Member not found');
    }

    // Role checks: non-self removal requires ADMIN+ and ADMIN cannot remove OWNER/ADMIN
    if (!isSelf) {
      if ((ROLE_HIERARCHY[actorMembership.role] ?? 0) < ROLE_HIERARCHY.ADMIN) {
        throw new ForbiddenException('Insufficient role to remove members');
      }

      if (
        actorMembership.role === 'ADMIN' &&
        (targetMembership.role === 'OWNER' || targetMembership.role === 'ADMIN')
      ) {
        throw new ForbiddenException(
          'Admins cannot remove OWNER or ADMIN members',
        );
      }
    }

    // Prevent removing or leaving as the last OWNER
    if (targetMembership.role === 'OWNER') {
      const members =
        await this.memberRepo.findByOrganizationId(organizationId);
      const ownerCount = members.filter((m) => m.role === 'OWNER').length;
      if (ownerCount <= 1) {
        throw new ForbiddenException(
          isSelf
            ? 'Cannot leave organization as the last OWNER'
            : 'Cannot remove last OWNER',
        );
      }
    }

    const removed = await this.memberRepo.remove(organizationId, targetUserId);
    if (!removed) {
      throw new NotFoundException('Member not found');
    }

    this.logger.info(
      { organizationId, actorUserId, targetUserId },
      'Member removed',
    );
  }
}
