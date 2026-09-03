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
} from '../../domain/organization-member.repository.port';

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

    const organizationId =
      request.params.orgId ??
      request.params.organizationId ??
      request.params.id;

    if (!organizationId) {
      throw new ForbiddenException('Organization ID required');
    }

    const membership = await this.memberRepo.findByOrgAndUser(
      organizationId,
      user.userId,
    );

    if (!membership) {
      throw new ForbiddenException('Not a member of this organization');
    }

    request.organization = {
      organizationId: membership.organizationId,
      role: membership.role,
    };

    return true;
  }
}
