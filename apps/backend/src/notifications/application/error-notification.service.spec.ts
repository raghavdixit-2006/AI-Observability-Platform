import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';
import type { MailConfig } from '../../config/mail.configuration';
import type { OrganizationMemberRepository } from '../../organizations/domain/organization-member.repository.port';
import type { OrganizationMember } from '../../organizations/domain/organization-member.entity';
import type { OrganizationRepository } from '../../organizations/domain/organization.repository.port';
import type { Organization } from '../../organizations/domain/organization.entity';
import type { OrganizationRole } from '../../organizations/domain/organization-role';
import type { ProjectRepository } from '../../projects/domain/project.repository.port';
import type { Project } from '../../projects/domain/project.entity';
import type { UsersService } from '../../users/application/users.service';
import type { User } from '../../users/domain/user.entity';
import type { ErrorDetectedEvent } from '../domain/error-detected.event';
import type { MailService, OutboundMail } from '../infrastructure/mail.service';
import { ErrorNotificationService } from './error-notification.service';

const organization: Organization = {
  id: 'org-1',
  name: 'Acme Corp',
  slug: 'acme-corp',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
};

const project: Project = {
  id: 'proj-1',
  organizationId: 'org-1',
  name: 'Payments API',
  slug: 'payments-api',
  description: null,
  status: 'ACTIVE',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  deletedAt: null,
};

const errorEvent: ErrorDetectedEvent = {
  organizationId: 'org-1',
  projectId: 'proj-1',
  eventId: 'evt-1',
  service: 'payment-service',
  level: 'error',
  message: 'Payment gateway timeout',
  classification: 'ERROR',
  confidence: 0.92,
  detectedAt: '2026-11-24T10:15:30.000Z',
  source: 'ingestion',
};

function buildMember(
  userId: string,
  role: OrganizationRole,
): OrganizationMember {
  return {
    organizationId: organization.id,
    userId,
    role,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

function buildUser(
  id: string,
  email: string,
  deletedAt: Date | null = null,
): User {
  return {
    id,
    email,
    displayName: null,
    passwordHash: 'hash',
    emailVerifiedAt: null,
    tokenVersion: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt,
  };
}

describe('ErrorNotificationService', () => {
  let mailService: { isEnabled: jest.Mock; send: jest.Mock };
  let memberRepository: { findByOrganizationId: jest.Mock };
  let organizationRepository: { findById: jest.Mock };
  let projectRepository: { findByIdAndOrganization: jest.Mock };
  let usersService: { findById: jest.Mock };
  let redis: { set: jest.Mock };
  let logger: {
    setContext: jest.Mock;
    info: jest.Mock;
    debug: jest.Mock;
    error: jest.Mock;
    warn: jest.Mock;
  };

  const ownerUser = buildUser('user-owner', 'owner@acme.test');

  beforeEach(() => {
    jest.clearAllMocks();

    mailService = {
      isEnabled: jest.fn().mockReturnValue(true),
      send: jest.fn().mockResolvedValue(undefined),
    };
    memberRepository = {
      findByOrganizationId: jest
        .fn()
        .mockResolvedValue([
          buildMember('user-owner', 'OWNER'),
          buildMember('user-admin', 'ADMIN'),
        ]),
    };
    organizationRepository = {
      findById: jest.fn().mockResolvedValue(organization),
    };
    projectRepository = {
      findByIdAndOrganization: jest.fn().mockResolvedValue(project),
    };
    usersService = {
      findById: jest
        .fn()
        .mockImplementation((id: string) =>
          id === 'user-owner'
            ? Promise.resolve(ownerUser)
            : Promise.resolve(null),
        ),
    };
    redis = { set: jest.fn().mockResolvedValue('OK') };
    logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
    };
  });

  function createService(
    overrides: Partial<MailConfig> = {},
  ): ErrorNotificationService {
    const config: MailConfig = {
      enabled: true,
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: '',
      pass: '',
      from: 'AI Observability <no-reply@example.test>',
      alertCooldownSeconds: 300,
      dashboardUrl: 'http://localhost:3000',
      ...overrides,
    };
    const configService = {
      getOrThrow: jest.fn().mockReturnValue(config),
    };

    return new ErrorNotificationService(
      mailService as unknown as MailService,
      memberRepository as unknown as OrganizationMemberRepository,
      organizationRepository as unknown as OrganizationRepository,
      projectRepository as unknown as ProjectRepository,
      usersService as unknown as UsersService,
      redis as unknown as Redis,
      configService as unknown as ConfigService,
      logger as unknown as PinoLogger,
    );
  }

  it('emails the organization owner with the rendered alert', async () => {
    const service = createService();

    await service.notify(errorEvent);

    expect(redis.set).toHaveBeenCalledWith(
      'notifications:error-alert:org-1:proj-1',
      expect.any(String),
      'EX',
      300,
      'NX',
    );
    expect(mailService.send).toHaveBeenCalledTimes(1);
    expect(mailService.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@acme.test',
        subject: '[ERROR] Payments API — Payment gateway timeout',
      }),
    );
    const [sentMail] = mailService.send.mock.calls[0] as [OutboundMail];
    expect(sentMail.text).toContain('Acme Corp');
    expect(sentMail.html).toContain('Payment gateway timeout');
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        projectId: 'proj-1',
        recipients: 1,
        source: 'ingestion',
      }),
      'Error alert email sent to organization owner',
    );
  });

  it('sends one email per distinct owner address and de-duplicates', async () => {
    memberRepository.findByOrganizationId.mockResolvedValue([
      buildMember('user-owner', 'OWNER'),
      buildMember('user-owner-2', 'OWNER'),
    ]);
    usersService.findById.mockImplementation((id: string) =>
      Promise.resolve(
        buildUser(
          id,
          id === 'user-owner-2' ? 'second@acme.test' : 'owner@acme.test',
        ),
      ),
    );
    const service = createService();

    await service.notify(errorEvent);

    expect(mailService.send).toHaveBeenCalledTimes(2);
    expect(mailService.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@acme.test' }),
    );
    expect(mailService.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'second@acme.test' }),
    );
  });

  it('does nothing when email notifications are disabled', async () => {
    mailService.isEnabled.mockReturnValue(false);
    const service = createService({ enabled: false });

    await service.notify(errorEvent);

    expect(redis.set).not.toHaveBeenCalled();
    expect(organizationRepository.findById).not.toHaveBeenCalled();
    expect(mailService.send).not.toHaveBeenCalled();
  });

  it('suppresses an alert while the cooldown key is still held', async () => {
    redis.set.mockResolvedValue(null);
    const service = createService();

    await service.notify(errorEvent);

    expect(organizationRepository.findById).not.toHaveBeenCalled();
    expect(mailService.send).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-1', projectId: 'proj-1' }),
      'Error alert suppressed by cooldown',
    );
  });

  it('skips the throttle when the cooldown is disabled', async () => {
    const service = createService({ alertCooldownSeconds: 0 });

    await service.notify(errorEvent);

    expect(redis.set).not.toHaveBeenCalled();
    expect(mailService.send).toHaveBeenCalledTimes(1);
  });

  it('fails closed when Redis is unavailable', async () => {
    redis.set.mockRejectedValue(new Error('Redis connection refused'));
    const service = createService();

    await expect(service.notify(errorEvent)).resolves.toBeUndefined();

    expect(mailService.send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'Redis connection refused' }),
      'Error alert skipped because the throttle could not be acquired',
    );
  });

  it('skips the alert when the organization or project no longer exists', async () => {
    organizationRepository.findById.mockResolvedValue(null);
    const service = createService();

    await service.notify(errorEvent);

    expect(mailService.send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-1', projectId: 'proj-1' }),
      'Skipping error alert because the organization or project no longer exists',
    );
  });

  it('skips the alert when no owner has a usable email address', async () => {
    memberRepository.findByOrganizationId.mockResolvedValue([
      buildMember('user-owner', 'OWNER'),
      buildMember('user-deleted', 'OWNER'),
    ]);
    usersService.findById.mockImplementation((id: string) => {
      if (id === 'user-owner') {
        return Promise.resolve(buildUser(id, ''));
      }
      if (id === 'user-deleted') {
        return Promise.resolve(
          buildUser(id, 'deleted@acme.test', new Date('2026-01-01T00:00:00Z')),
        );
      }
      return Promise.resolve(null);
    });
    const service = createService();

    await service.notify(errorEvent);

    expect(mailService.send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { organizationId: 'org-1' },
      'Skipping error alert because the organization has no owner with an email address',
    );
  });

  it('ignores members who are not owners', async () => {
    memberRepository.findByOrganizationId.mockResolvedValue([
      buildMember('user-admin', 'ADMIN'),
      buildMember('user-member', 'MEMBER'),
    ]);
    const service = createService();

    await service.notify(errorEvent);

    expect(usersService.findById).not.toHaveBeenCalled();
    expect(mailService.send).not.toHaveBeenCalled();
  });

  it('swallows lookup failures so classification is never affected', async () => {
    memberRepository.findByOrganizationId.mockRejectedValue(
      new Error('database unavailable'),
    );
    const service = createService();

    await expect(service.notify(errorEvent)).resolves.toBeUndefined();

    expect(mailService.send).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'database unavailable' }),
      'Failed to send error alert email',
    );
  });

  it('logs partial delivery failures without throwing', async () => {
    memberRepository.findByOrganizationId.mockResolvedValue([
      buildMember('user-owner', 'OWNER'),
      buildMember('user-owner-2', 'OWNER'),
    ]);
    usersService.findById.mockImplementation((id: string) =>
      Promise.resolve(buildUser(id, `${id}@acme.test`)),
    );
    mailService.send
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('SMTP rejected recipient'));
    const service = createService();

    await expect(service.notify(errorEvent)).resolves.toBeUndefined();

    expect(mailService.send).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ failed: 1, total: 2 }),
      'One or more error alert emails failed to send',
    );
  });
});
