import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { JwtAuthContext } from '../context/request-context';

/**
 * Injects the authenticated JWT context (userId, email, jti, kid, tokenVersion).
 * Use on handlers behind JwtAuthGuard. Throws if no JWT auth (developer error).
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtAuthContext => {
    const request = ctx.switchToHttp().getRequest<{
      user?: JwtAuthContext;
    }>();
    const user = request.user;
    if (!user || user.type !== 'jwt') {
      throw new Error(
        'CurrentUser used outside JwtAuthGuard context — ensure @UseGuards(JwtAuthGuard)',
      );
    }
    return user;
  },
);
