import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface ProjectContext {
  projectId: string;
  organizationId: string;
}

/**
 * Injects minimal project context resolved by ProjectScopeGuard.
 * Throws if used outside project-scoped route.
 */
export const CurrentProject = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ProjectContext => {
    const request = ctx.switchToHttp().getRequest<{
      project?: ProjectContext;
    }>();
    const project = request.project;
    if (!project) {
      throw new Error(
        'CurrentProject used outside ProjectScopeGuard — ensure guard is applied',
      );
    }
    return project;
  },
);
