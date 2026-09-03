import { ForbiddenException } from '@nestjs/common';
import { ProjectScopeGuard } from './project-scope.guard';

describe('ProjectScopeGuard', () => {
  let guard: ProjectScopeGuard;
  let projectRepo: { findByIdAndOrganization: jest.Mock };
  let logger: { setContext: jest.Mock };

  beforeEach(() => {
    projectRepo = { findByIdAndOrganization: jest.fn() };
    logger = { setContext: jest.fn() };
    guard = new ProjectScopeGuard(projectRepo as never, logger as never);
  });

  const createContext = (
    params: Record<string, string>,
    org?: { organizationId: string },
  ) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          params,
          organization: org,
          project: undefined,
        }),
      }),
    }) as never;

  it('allows when project belongs to org', async () => {
    projectRepo.findByIdAndOrganization.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
    });
    const request: {
      params: Record<string, string>;
      organization: { organizationId: string; role: string };
      project?: { projectId: string; organizationId: string };
    } = {
      params: { projectId: 'proj-1' },
      organization: { organizationId: 'org-1', role: 'MEMBER' },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
      'proj-1',
      'org-1',
    );
    expect(request.project?.projectId).toBe('proj-1');
    expect(request.project?.organizationId).toBe('org-1');
  });

  it('rejects when organization context missing', async () => {
    const ctx = createContext({ projectId: 'p1' }, undefined);
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('rejects when project not found in org (cross-org)', async () => {
    projectRepo.findByIdAndOrganization.mockResolvedValue(null);
    const ctx = createContext(
      { projectId: 'proj-1' },
      { organizationId: 'org-1', role: 'OWNER' },
    );
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
      'proj-1',
      'org-1',
    );
  });

  it('attaches minimal context, not full entity', async () => {
    projectRepo.findByIdAndOrganization.mockResolvedValue({
      id: 'proj-1',
      organizationId: 'org-1',
      name: 'Secret Name',
      slug: 'secret-slug',
      description: 'secret',
    });
    const request: {
      params: Record<string, string>;
      organization: { organizationId: string; role: string };
      project?: Record<string, unknown>;
    } = {
      params: { projectId: 'proj-1' },
      organization: { organizationId: 'org-1', role: 'ADMIN' },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await guard.canActivate(ctx);
    expect(request.project).toEqual({
      projectId: 'proj-1',
      organizationId: 'org-1',
    });
    expect(request.project).not.toHaveProperty('name');
  });
});
