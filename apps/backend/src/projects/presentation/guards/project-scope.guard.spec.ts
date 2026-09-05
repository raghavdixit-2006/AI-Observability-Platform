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
    const orgId = '550e8400-e29b-41d4-a716-446655440001';
    const projId = '550e8400-e29b-41d4-a716-446655440002';
    projectRepo.findByIdAndOrganization.mockResolvedValue({
      id: projId,
      organizationId: orgId,
    });
    const request: {
      params: Record<string, string>;
      organization: { organizationId: string; role: string };
      project?: { projectId: string; organizationId: string };
    } = {
      params: { projectId: projId },
      organization: { organizationId: orgId, role: 'MEMBER' },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
      projId,
      orgId,
    );
    expect(request.project?.projectId).toBe(projId);
    expect(request.project?.organizationId).toBe(orgId);
  });

  it('rejects when organization context missing', async () => {
    const ctx = createContext({ projectId: 'p1' }, undefined);
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('rejects when project not found in org (cross-org)', async () => {
    const orgId = '550e8400-e29b-41d4-a716-446655440001';
    const projId = '550e8400-e29b-41d4-a716-446655440002';
    projectRepo.findByIdAndOrganization.mockResolvedValue(null);
    const ctx = createContext(
      { projectId: projId },
      { organizationId: orgId, role: 'OWNER' },
    );
    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
      projId,
      orgId,
    );
  });

  it('attaches minimal context, not full entity', async () => {
    const orgId = '550e8400-e29b-41d4-a716-446655440001';
    const projId = '550e8400-e29b-41d4-a716-446655440002';
    projectRepo.findByIdAndOrganization.mockResolvedValue({
      id: projId,
      organizationId: orgId,
      name: 'Secret Name',
      slug: 'secret-slug',
      description: 'secret',
    });
    const request: {
      params: Record<string, string>;
      organization: { organizationId: string; role: string };
      project?: Record<string, unknown>;
    } = {
      params: { projectId: projId },
      organization: { organizationId: orgId, role: 'ADMIN' },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    await guard.canActivate(ctx);
    expect(request.project).toEqual({
      projectId: projId,
      organizationId: orgId,
    });
    expect(request.project).not.toHaveProperty('name');
  });
});
