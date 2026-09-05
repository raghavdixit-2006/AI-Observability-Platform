import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  ORGANIZATION_MEMBER_REPOSITORY,
  type OrganizationMemberRepository,
} from '../../organizations/domain/organization-member.repository.port';

interface JwtUser {
  type: 'jwt';
  userId: string;
}

@Injectable()
export class OrgMembershipGuard implements CanActivate {
  constructor(
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepo: OrganizationMemberRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(OrgMembershipGuard.name);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      user?: JwtUser;
      params: Record<string, string>;
      organization?: { organizationId: string; role: string };
    }>();

    const user = request.user;
    if (!user || user.type !== 'jwt') {
      throw new ForbiddenException('Authentication required');
    }

    // Extract organizationId from params: :orgId, :organizationId, or :id for nested routes
    const organizationId =
      request.params.orgId ??
      request.params.organizationId ??
      request.params.id;

    if (!organizationId) {
      throw new ForbiddenException('Organization ID required');
    }

    // Enforce explicit organization_id scope: load membership with both ids
    const membership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      user.userId,
    );

    if (!membership) {
      // Security: do not reveal whether org exists or user is not member — treat as forbidden
      // For get organization we want 403, but for enumerate protection we could return 404
      // Here we throw Forbidden; service layer may convert to NotFound for get if desired
      throw new ForbiddenException('Not a member of this organization');
    }

    // Attach minimal organization context (reviewer §7 — keep small)
    request.organization = {
      organizationId: membership.organizationId,
      role: membership.role,
    };

    return true;
  }
}
