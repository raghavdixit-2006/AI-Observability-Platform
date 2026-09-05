import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../domain/project.repository.port';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ProjectScopeGuard implements CanActivate {
  constructor(
    @Inject(PROJECT_REPOSITORY)
    private readonly projectRepo: ProjectRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(ProjectScopeGuard.name);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      params: Record<string, string>;
      organization?: { organizationId: string; role: string };
      project?: { projectId: string; organizationId: string };
    }>();

    const orgContext = request.organization;
    if (!orgContext?.organizationId) {
      // Must be after OrgMembershipGuard
      throw new ForbiddenException('Organization context required');
    }

    const projectId = request.params.projectId ?? request.params.id;

    if (!projectId) {
      throw new ForbiddenException('Project ID required');
    }

    if (!UUID_REGEX.test(projectId)) {
      throw new BadRequestException('Invalid project ID');
    }

    // Hard invariant: BOTH ids in WHERE
    const project = await this.projectRepo.findByIdAndOrganization(
      projectId,
      orgContext.organizationId,
    );

    if (!project) {
      // Do not leak whether project exists in another org → generic 403
      throw new ForbiddenException('Project not found in this organization');
    }

    // Attach only minimal project context, never full entity
    request.project = {
      projectId: project.id,
      organizationId: project.organizationId,
    };

    return true;
  }
}
