import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OrganizationMembersService } from './organization-members.service';

describe('OrganizationMembersService', () => {
  let orgRepo: { findById: jest.Mock };
  let memberRepo: {
    findByOrgAndUser: jest.Mock;
    findByOrganizationId: jest.Mock;
    findByUserId: jest.Mock;
    create: jest.Mock;
    updateRole: jest.Mock;
    remove: jest.Mock;
  };
  let userRepo: { findById: jest.Mock };
  let logger: { info: jest.Mock; setContext: jest.Mock };
  let service: OrganizationMembersService;

  beforeEach(() => {
    orgRepo = { findById: jest.fn().mockResolvedValue({ id: 'org-1' }) };
    memberRepo = {
      findByOrgAndUser: jest.fn(),
      findByOrganizationId: jest.fn(),
      findByUserId: jest.fn(),
      create: jest.fn(),
      updateRole: jest.fn(),
      remove: jest.fn(),
    };
    userRepo = { findById: jest.fn() };
    logger = { info: jest.fn(), setContext: jest.fn() };
    service = new OrganizationMembersService(
      orgRepo as never,
      memberRepo,
      userRepo as never,
      logger as never,
    );
  });

  describe('list', () => {
    it('requires membership', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(service.list('org-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('returns members when is member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'VIEWER' });
      memberRepo.findByOrganizationId.mockResolvedValue([{ role: 'OWNER' }]);
      const list = await service.list('org-1', 'user-1');
      expect(list).toHaveLength(1);
      expect(memberRepo.findByOrganizationId).toHaveBeenCalledWith('org-1');
    });
  });

  describe('add', () => {
    it('allows OWNER to add MEMBER', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValueOnce({ role: 'OWNER' }); // actor
      userRepo.findById.mockResolvedValue({ id: 'user-2' });
      memberRepo.findByOrgAndUser.mockResolvedValueOnce(null); // duplicate check
      memberRepo.create.mockResolvedValue({
        organizationId: 'org-1',
        userId: 'user-2',
        role: 'MEMBER',
      });

      const m = await service.add('org-1', 'user-1', {
        userId: 'user-2',
        role: 'MEMBER',
      });
      expect(m.role).toBe('MEMBER');
    });

    it('prevents ADMIN from adding OWNER', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      await expect(
        service.add('org-1', 'user-1', { userId: 'user-2', role: 'OWNER' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents MEMBER from adding', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.add('org-1', 'user-1', { userId: 'user-2', role: 'MEMBER' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws Conflict on duplicate membership', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' })
        .mockResolvedValueOnce({ role: 'MEMBER' }); // existing
      userRepo.findById.mockResolvedValue({ id: 'user-2' });
      await expect(
        service.add('org-1', 'user-1', { userId: 'user-2', role: 'MEMBER' }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws NotFound for nonexistent user', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      userRepo.findById.mockResolvedValue(null);
      await expect(
        service.add('org-1', 'user-1', { userId: 'no-user', role: 'MEMBER' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws Forbidden for non-member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(
        service.add('org-1', 'user-1', { userId: 'user-2', role: 'MEMBER' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('changeRole', () => {
    it('allows OWNER to change any role', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' }) // actor
        .mockResolvedValueOnce({ role: 'MEMBER' }); // target
      memberRepo.updateRole.mockResolvedValue({
        organizationId: 'org-1',
        userId: 'user-2',
        role: 'ADMIN',
      });

      const m = await service.changeRole('org-1', 'user-1', 'user-2', 'ADMIN');
      expect(m.role).toBe('ADMIN');
    });

    it('prevents ADMIN from promoting to OWNER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'ADMIN' })
        .mockResolvedValueOnce({ role: 'MEMBER' });
      await expect(
        service.changeRole('org-1', 'user-1', 'user-2', 'OWNER'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents ADMIN from demoting OWNER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'ADMIN' })
        .mockResolvedValueOnce({ role: 'OWNER' });
      await expect(
        service.changeRole('org-1', 'user-1', 'user-2', 'MEMBER'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents demoting last OWNER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' })
        .mockResolvedValueOnce({ role: 'OWNER' });
      memberRepo.findByOrganizationId.mockResolvedValue([{ role: 'OWNER' }]);
      await expect(
        service.changeRole('org-1', 'user-1', 'user-2', 'ADMIN'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('prevents MEMBER from changing roles', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.changeRole('org-1', 'user-1', 'user-2', 'ADMIN'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('allows OWNER to remove MEMBER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' })
        .mockResolvedValueOnce({ role: 'MEMBER' });
      memberRepo.remove.mockResolvedValue(true);

      await expect(
        service.remove('org-1', 'user-1', 'user-2'),
      ).resolves.toBeUndefined();
    });

    it('prevents ADMIN from removing OWNER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'ADMIN' })
        .mockResolvedValueOnce({ role: 'OWNER' });
      await expect(service.remove('org-1', 'user-1', 'user-2')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('prevents removing last OWNER', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' })
        .mockResolvedValueOnce({ role: 'OWNER' });
      memberRepo.findByOrganizationId.mockResolvedValue([{ role: 'OWNER' }]);
      await expect(service.remove('org-1', 'user-1', 'user-2')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('prevents MEMBER from removing', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(service.remove('org-1', 'user-1', 'user-2')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('allows MEMBER to remove themselves (leave org)', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      memberRepo.remove.mockResolvedValue(true);

      await expect(
        service.remove('org-1', 'user-1', 'user-1'),
      ).resolves.toBeUndefined();
      expect(memberRepo.remove).toHaveBeenCalledWith('org-1', 'user-1');
    });

    it('prevents last OWNER from leaving the organization', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      memberRepo.findByOrganizationId.mockResolvedValue([{ role: 'OWNER' }]);

      await expect(
        service.remove('org-1', 'user-1', 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFound for non-member target', async () => {
      memberRepo.findByOrgAndUser
        .mockResolvedValueOnce({ role: 'OWNER' })
        .mockResolvedValueOnce(null);
      await expect(service.remove('org-1', 'user-1', 'user-2')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
