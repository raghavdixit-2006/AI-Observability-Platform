import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  let orgRepo: {
    create: jest.Mock;
    findById: jest.Mock;
    findBySlug: jest.Mock;
    findByIds: jest.Mock;
    update: jest.Mock;
  };
  let memberRepo: {
    findByOrgAndUser: jest.Mock;
    findByUserId: jest.Mock;
    create: jest.Mock;
  };
  let logger: { info: jest.Mock; error: jest.Mock; setContext: jest.Mock };
  let service: OrganizationsService;

  beforeEach(() => {
    orgRepo = {
      create: jest.fn(),
      findById: jest.fn(),
      findBySlug: jest.fn(),
      findByIds: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    memberRepo = {
      findByOrgAndUser: jest.fn(),
      findByUserId: jest.fn(),
      create: jest.fn(),
    };
    logger = { info: jest.fn(), error: jest.fn(), setContext: jest.fn() };
    service = new OrganizationsService(
      orgRepo,
      memberRepo as never,
      logger as never,
    );
  });

  describe('create', () => {
    it('creates organization and makes creator OWNER', async () => {
      orgRepo.findBySlug.mockResolvedValue(null);
      orgRepo.create.mockResolvedValue({
        id: 'org-1',
        name: 'Test Org',
        slug: 'test-org',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      });
      memberRepo.create.mockResolvedValue({});

      const org = await service.create('user-1', {
        name: 'Test Org',
        slug: 'test-org',
      });

      expect(orgRepo.findBySlug).toHaveBeenCalledWith('test-org');
      expect(orgRepo.create).toHaveBeenCalledWith({
        name: 'Test Org',
        slug: 'test-org',
      });
      expect(memberRepo.create).toHaveBeenCalledWith({
        organizationId: 'org-1',
        userId: 'user-1',
        role: 'OWNER',
      });
      expect(org.id).toBe('org-1');
    });

    it('throws Conflict when slug already exists', async () => {
      orgRepo.findBySlug.mockResolvedValue({ id: 'existing' });
      await expect(
        service.create('user-1', { name: 'Test', slug: 'test-org' }),
      ).rejects.toThrow(ConflictException);
      expect(orgRepo.create).not.toHaveBeenCalled();
    });

    it('handles race duplicate via 23505', async () => {
      orgRepo.findBySlug.mockResolvedValue(null);
      const err = Object.assign(new Error('duplicate'), { code: '23505' });
      orgRepo.create.mockRejectedValue(err);
      await expect(
        service.create('user-1', { name: 'Test', slug: 'dup' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('get', () => {
    it('returns organization when user is member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      orgRepo.findById.mockResolvedValue({
        id: 'org-1',
        name: 'Org',
        slug: 'org',
      });

      const org = await service.get('org-1', 'user-1');
      expect(memberRepo.findByOrgAndUser).toHaveBeenCalledWith(
        'org-1',
        'user-1',
      );
      expect(org.id).toBe('org-1');
    });

    it('throws Forbidden when not a member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(service.get('org-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFound when organization does not exist', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      orgRepo.findById.mockResolvedValue(null);
      await expect(service.get('org-1', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('listForUser', () => {
    it('returns organizations for user members only', async () => {
      memberRepo.findByUserId.mockResolvedValue([
        { organizationId: 'org-1' },
        { organizationId: 'org-2' },
      ]);
      orgRepo.findByIds.mockResolvedValue([
        { id: 'org-1', slug: 'org-1' },
        { id: 'org-2', slug: 'org-2' },
      ]);

      const orgs = await service.listForUser('user-1');
      expect(memberRepo.findByUserId).toHaveBeenCalledWith('user-1');
      expect(orgRepo.findByIds).toHaveBeenCalledWith(['org-1', 'org-2']);
      expect(orgs).toHaveLength(2);
    });

    it('returns empty when user has no memberships', async () => {
      memberRepo.findByUserId.mockResolvedValue([]);
      const orgs = await service.listForUser('user-1');
      expect(orgs).toEqual([]);
      expect(orgRepo.findByIds).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('allows OWNER/ADMIN to update', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      orgRepo.findBySlug.mockResolvedValue(null);
      orgRepo.update.mockResolvedValue({ id: 'org-1', name: 'New Name' });

      const org = await service.update('org-1', 'user-1', { name: 'New Name' });
      expect(org.name).toBe('New Name');
    });

    it('throws Forbidden for MEMBER/VIEWER', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.update('org-1', 'user-1', { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws Conflict when new slug already taken', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      orgRepo.findBySlug.mockResolvedValue({ id: 'other-org' });
      await expect(
        service.update('org-1', 'user-1', { slug: 'taken' }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws NotFound when org not found on update', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      orgRepo.findBySlug.mockResolvedValue(null);
      orgRepo.update.mockResolvedValue(null);
      await expect(
        service.update('org-1', 'user-1', { name: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete', () => {
    it('allows OWNER to soft-delete organization', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      orgRepo.softDelete.mockResolvedValue({ id: 'org-1' });

      await expect(service.delete('org-1', 'user-1')).resolves.toBeUndefined();
      expect(orgRepo.softDelete).toHaveBeenCalledWith('org-1');
    });

    it('forbids ADMIN to delete organization (strict ownership)', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      await expect(service.delete('org-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(orgRepo.softDelete).not.toHaveBeenCalled();
    });

    it('forbids MEMBER to delete organization', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(service.delete('org-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFound if org does not exist', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      orgRepo.softDelete.mockResolvedValue(null);

      await expect(service.delete('org-1', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('ensureDefaultOrganization', () => {
    it('returns existing organization if user already belongs to one', async () => {
      memberRepo.findByUserId.mockResolvedValue([{ organizationId: 'org-1' }]);
      orgRepo.findById.mockResolvedValue({ id: 'org-1', name: 'Existing Org' });

      const org = await service.ensureDefaultOrganization('user-1');
      expect(org.id).toBe('org-1');
      expect(orgRepo.create).not.toHaveBeenCalled();
    });

    it('creates a default organization with user as OWNER when user has none', async () => {
      memberRepo.findByUserId.mockResolvedValue([]);
      orgRepo.findBySlug.mockResolvedValue(null);
      orgRepo.create.mockResolvedValue({
        id: 'default-org-id',
        name: 'Default Organization',
        slug: 'default-user1234',
      });
      memberRepo.create.mockResolvedValue({});

      const org = await service.ensureDefaultOrganization(
        'user1234-5678-90ab-cdef-1234567890ab',
        'test@example.com',
      );

      expect(org.id).toBe('default-org-id');
      expect(orgRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          slug: 'default-user1234',
        }),
      );
      expect(memberRepo.create).toHaveBeenCalledWith({
        organizationId: 'default-org-id',
        userId: 'user1234-5678-90ab-cdef-1234567890ab',
        role: 'OWNER',
      });
    });
  });
});
