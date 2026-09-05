import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface OrganizationContext {
  organizationId: string;
  role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
}

/**
 * Injects the organization membership context resolved by OrgMembershipGuard.
 * Throws if used outside organization-scoped route.
 */
export const CurrentOrganization = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrganizationContext => {
    const request = ctx.switchToHttp().getRequest<{
      organization?: OrganizationContext;
    }>();
    const org = request.organization;
    if (!org) {
      throw new Error(
        'CurrentOrganization used outside OrgMembershipGuard — ensure guard is applied',
      );
    }
    return org;
  },
);
