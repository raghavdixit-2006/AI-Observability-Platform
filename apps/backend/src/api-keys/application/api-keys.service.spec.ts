import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';

describe('ApiKeysService', () => {
  let apiKeyRepo: {
    create: jest.Mock;
    findByIdAndProject: jest.Mock;
    findByPrefix: jest.Mock;
    listByProject: jest.Mock;
    revoke: jest.Mock;
    updateLastUsed: jest.Mock;
  };
  let projectRepo: { findByIdAndOrganization: jest.Mock };
  let memberRepo: { findByOrgAndUser: jest.Mock };
  let generator: {
    generate: jest.Mock;
    extractPrefix: jest.Mock;
    extractSecret: jest.Mock;
    verify: jest.Mock;
  };
  let logger: { info: jest.Mock; setContext: jest.Mock };
  let service: ApiKeysService;

  beforeEach(() => {
    apiKeyRepo = {
      create: jest.fn(),
      findByIdAndProject: jest.fn(),
      findByPrefix: jest.fn(),
      listByProject: jest.fn(),
      revoke: jest.fn(),
      updateLastUsed: jest.fn().mockResolvedValue(undefined),
    };
    projectRepo = {
      findByIdAndOrganization: jest
        .fn()
        .mockResolvedValue({ id: 'proj-1', organizationId: 'org-1' }),
    };
    memberRepo = {
      findByOrgAndUser: jest.fn().mockResolvedValue({ role: 'OWNER' }),
    };
    generator = {
      generate: jest.fn().mockReturnValue({
        rawKey: 'ak_live_abc123_secret',
        prefix: 'abc123',
        keyHash: 'hash123',
      }),
      extractPrefix: jest.fn().mockReturnValue('abc123'),
      extractSecret: jest.fn().mockReturnValue('secret'),
      verify: jest.fn().mockReturnValue(true),
    };
    logger = { info: jest.fn(), setContext: jest.fn() };
    service = new ApiKeysService(
      apiKeyRepo,
      projectRepo as never,
      memberRepo as never,
      generator as never,
      logger as never,
    );
  });

  describe('create', () => {
    it('allows OWNER to create', async () => {
      apiKeyRepo.create.mockResolvedValue({ id: 'key-1', prefix: 'abc123' });
      const result = await service.create('org-1', 'proj-1', 'user-1', {
        name: 'My Key',
        expiresAt: null,
      });
      expect(result.rawKey).toBe('ak_live_abc123_secret');
      expect(apiKeyRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 'proj-1',
          organizationId: 'org-1',
          prefix: 'abc123',
          keyHash: 'hash123',
          name: 'My Key',
        }),
      );
    });

    it('forbids VIEWER to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'VIEWER' });
      await expect(
        service.create('org-1', 'proj-1', 'user-1', {
          name: 'X',
          expiresAt: null,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forbids MEMBER to create', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'MEMBER' });
      await expect(
        service.create('org-1', 'proj-1', 'user-1', {
          name: 'X',
          expiresAt: null,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects cross-org project', async () => {
      projectRepo.findByIdAndOrganization.mockResolvedValue(null);
      await expect(
        service.create('org-1', 'proj-1', 'user-1', {
          name: 'X',
          expiresAt: null,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects expired expiresAt', async () => {
      await expect(
        service.create('org-1', 'proj-1', 'user-1', {
          name: 'X',
          expiresAt: new Date(Date.now() - 1000).toISOString(),
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('list', () => {
    it('allows VIEWER to list', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'VIEWER' });
      apiKeyRepo.listByProject.mockResolvedValue([{ id: 'k1' }]);
      const list = await service.list('org-1', 'proj-1', 'user-1');
      expect(apiKeyRepo.listByProject).toHaveBeenCalledWith('proj-1', 'org-1');
      expect(list).toHaveLength(1);
    });

    it('forbids non-member', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue(null);
      await expect(service.list('org-1', 'proj-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('revoke', () => {
    it('allows ADMIN to revoke', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'ADMIN' });
      apiKeyRepo.revoke.mockResolvedValue({ id: 'k1' });
      await expect(
        service.revoke('org-1', 'proj-1', 'k1', 'user-1'),
      ).resolves.toBeUndefined();
    });

    it('throws NotFound when key not found', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      apiKeyRepo.revoke.mockResolvedValue(null);
      await expect(
        service.revoke('org-1', 'proj-1', 'bad', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('rotate', () => {
    it('creates new and revokes old', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      apiKeyRepo.findByIdAndProject.mockResolvedValue({
        id: 'k1',
        name: 'Old',
        revokedAt: null,
        expiresAt: null,
      });
      apiKeyRepo.create.mockResolvedValue({ id: 'k2', prefix: 'new' });
      apiKeyRepo.revoke.mockResolvedValue({ id: 'k1' });

      const result = await service.rotate('org-1', 'proj-1', 'k1', 'user-1');
      expect(apiKeyRepo.create).toHaveBeenCalled();
      expect(apiKeyRepo.revoke).toHaveBeenCalledWith('k1', 'proj-1', 'org-1');
      expect(result.rawKey).toBeDefined();
    });

    it('rejects revoked key', async () => {
      memberRepo.findByOrgAndUser.mockResolvedValue({ role: 'OWNER' });
      apiKeyRepo.findByIdAndProject.mockResolvedValue({
        id: 'k1',
        revokedAt: new Date(),
      });
      await expect(
        service.rotate('org-1', 'proj-1', 'k1', 'user-1'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('validateRawKey', () => {
    it('validates correct key', async () => {
      generator.extractPrefix.mockReturnValue('abc123');
      generator.extractSecret.mockReturnValue('secret');
      generator.verify.mockReturnValue(true);
      apiKeyRepo.findByPrefix.mockResolvedValue({
        id: 'k1',
        prefix: 'abc123',
        keyHash: 'hash',
        revokedAt: null,
        expiresAt: null,
        projectId: 'proj-1',
        organizationId: 'org-1',
      });

      const key = await service.validateRawKey('ak_live_abc123_secret');
      expect(key.id).toBe('k1');
      expect(apiKeyRepo.updateLastUsed).toHaveBeenCalledWith('k1');
    });

    it('rejects revoked', async () => {
      generator.extractPrefix.mockReturnValue('abc123');
      apiKeyRepo.findByPrefix.mockResolvedValue({
        id: 'k1',
        revokedAt: new Date(),
      });
      await expect(
        service.validateRawKey('ak_live_abc123_secret'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects expired', async () => {
      generator.extractPrefix.mockReturnValue('abc123');
      apiKeyRepo.findByPrefix.mockResolvedValue({
        id: 'k1',
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(
        service.validateRawKey('ak_live_abc123_secret'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects invalid prefix', async () => {
      generator.extractPrefix.mockReturnValue(null);
      await expect(service.validateRawKey('bad')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects bad hash', async () => {
      generator.extractPrefix.mockReturnValue('abc123');
      generator.extractSecret.mockReturnValue('secret');
      generator.verify.mockReturnValue(false);
      apiKeyRepo.findByPrefix.mockResolvedValue({
        id: 'k1',
        revokedAt: null,
        expiresAt: null,
        keyHash: 'hash',
      });
      await expect(
        service.validateRawKey('ak_live_abc123_secret'),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
