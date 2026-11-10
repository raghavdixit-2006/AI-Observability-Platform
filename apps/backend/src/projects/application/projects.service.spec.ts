import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ProjectsService } from './projects.service';

describe('ProjectsService', () => {
  let projectRepo: {
    create: jest.Mock;
    findByIdAndOrganization: jest.Mock;
    findBySlugAndOrganization: jest.Mock;
    listByOrganization: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let orgRepo: { findById: jest.Mock };
  let memberRepo: { findByOrgAndUser: jest.Mock };
  let logger: { info: jest.Mock; setContext: jest.Mock };
  let service: ProjectsService;

  beforeEach(() => {
    projectRepo = {
      create: jest.fn(),
      findByIdAndOrganization: jest.fn(),
      findBySlugAndOrganization: jest.fn(),
      listByOrganization: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    orgRepo = { findById: jest.fn().mockResolvedValue({ id: 'org-1' }) };
    memberRepo = { findByOrgAndUser: jest.fn() };
    logger = { info: jest.fn(), setContext: jest.fn() };
    service = new ProjectsService(
      projectRepo,
      orgRepo as never,
      memberRepo as never,
      logger as never,
    );
  });

  describe('create', () => {
    it('allows OWNER to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      projectRepo.findBySlugAndOrganization.mockResolvedValue(null);
      projectRepo.create.mockResolvedValue({
        id: 'proj-1',
        organizationId: 'org-1',
        slug: 'proj',
      });

      const p = await service.create('org-1', 'user-1', {
        name: 'Proj',
        slug: 'proj',
      });
      expect(projectRepo.create).toHaveBeenCalledWith({
        organizationId: 'org-1',
        name: 'Proj',
        slug: 'proj',
        description: null,
        createdBy: 'user-1',
      });
      expect(p.slug).toBe('proj');
    });

    it('allows ADMIN to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      projectRepo.findBySlugAndOrganization.mockResolvedValue(null);
      projectRepo.create.mockResolvedValue({ id: 'p1' });
      await expect(
        service.create('org-1', 'user-1', { name: 'X', slug: 'x' }),
      ).resolves.toBeDefined();
    });

    it('forbids MEMBER to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.create('org-1', 'user-1', { name: 'X', slug: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids VIEWER to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'VIEWER' });
      await expect(
        service.create('org-1', 'user-1', { name: 'X', slug: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids non-member to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(
        service.create('org-1', 'user-1', { name: 'X', slug: 'x' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('conflicts on duplicate slug within same org', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      projectRepo.findBySlugAndOrganization.mockResolvedValue({ id: 'other' });
      await expect(
        service.create('org-1', 'user-1', { name: 'X', slug: 'dup' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('list', () => {
    it('returns projects scoped to organization', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      projectRepo.listByOrganization.mockResolvedValue([{ id: 'p1' }]);
      const list = await service.list('org-1', 'user-1');
      expect(projectRepo.listByOrganization).toHaveBeenCalledWith('org-1');
      expect(list).toHaveLength(1);
    });

    it('forbids non-member to list', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(service.list('org-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('get', () => {
    it('returns project when org and project match', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'VIEWER' });
      projectRepo.findByIdAndOrganization.mockResolvedValue({
        id: 'p1',
        organizationId: 'org-1',
      });
      const p = await service.get('org-1', 'p1', 'user-1');
      expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
        'p1',
        'org-1',
      );
      expect(p.id).toBe('p1');
    });

    it('forbids cross-org access (IDOR)', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      projectRepo.findByIdAndOrganization.mockResolvedValue(null);
      await expect(service.get('org-1', 'p1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(projectRepo.findByIdAndOrganization).toHaveBeenCalledWith(
        'p1',
        'org-1',
      );
    });

    it('forbids non-member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(service.get('org-1', 'p1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('update', () => {
    it('allows ADMIN to update', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      projectRepo.findBySlugAndOrganization.mockResolvedValue(null);
      projectRepo.update.mockResolvedValue({ id: 'p1', name: 'New' });
      const p = await service.update('org-1', 'p1', 'user-1', {
        name: 'New',
      });
      expect(p.name).toBe('New');
      expect(projectRepo.update).toHaveBeenCalledWith('p1', 'org-1', {
        name: 'New',
      });
    });

    it('forbids MEMBER to update', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.update('org-1', 'p1', 'user-1', { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('conflicts on duplicate slug', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      projectRepo.findBySlugAndOrganization.mockResolvedValue({ id: 'other' });
      await expect(
        service.update('org-1', 'p1', 'user-1', { slug: 'dup' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('delete', () => {
    it('allows ADMIN to soft-delete', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      projectRepo.softDelete.mockResolvedValue({ id: 'p1' });
      await expect(
        service.delete('org-1', 'p1', 'user-1'),
      ).resolves.toBeUndefined();
      expect(projectRepo.softDelete).toHaveBeenCalledWith('p1', 'org-1');
    });

    it('forbids MEMBER to delete', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(service.delete('org-1', 'p1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('forbids cross-org delete', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      projectRepo.softDelete.mockResolvedValue(null);
      await expect(service.delete('org-1', 'p1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
