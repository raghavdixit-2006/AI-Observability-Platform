import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';
import {
  MAIL_CONFIG_NAMESPACE,
  type MailConfig,
} from '../../config/mail.configuration';
import { REDIS_CLIENT } from '../../infrastructure/redis/redis.constants';
import {
  ORGANIZATION_MEMBER_REPOSITORY,
  type OrganizationMemberRepository,
} from '../../organizations/domain/organization-member.repository.port';
import {
  ORGANIZATION_REPOSITORY,
  type OrganizationRepository,
} from '../../organizations/domain/organization.repository.port';
import {
  PROJECT_REPOSITORY,
  type ProjectRepository,
} from '../../projects/domain/project.repository.port';
import { UsersService } from '../../users/application/users.service';
import type { ErrorDetectedEvent } from '../domain/error-detected.event';
import { MailService } from '../infrastructure/mail.service';
import { buildErrorAlertEmail } from '../infrastructure/templates/error-alert.template';

const THROTTLE_KEY_PREFIX = 'notifications:error-alert';

@Injectable()
export class ErrorNotificationService {
  private readonly cooldownSeconds: number;
  private readonly dashboardUrl: string;

  constructor(
    private readonly mailService: MailService,
    @Inject(ORGANIZATION_MEMBER_REPOSITORY)
    private readonly memberRepository: OrganizationMemberRepository,
    @Inject(ORGANIZATION_REPOSITORY)
    private readonly organizationRepository: OrganizationRepository,
    @Inject(PROJECT_REPOSITORY)
    private readonly projectRepository: ProjectRepository,
    private readonly usersService: UsersService,
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    const config = configService.getOrThrow<MailConfig>(MAIL_CONFIG_NAMESPACE);
    this.cooldownSeconds = config.alertCooldownSeconds;
    this.dashboardUrl = config.dashboardUrl;
    logger.setContext(ErrorNotificationService.name);
  }

  /**
   * Best-effort alert delivery. Classification must never fail because email
   * delivery failed, so every error is logged and swallowed here.
   */
  async notify(event: ErrorDetectedEvent): Promise<void> {
    try {
      if (!this.mailService.isEnabled()) return;
      if (!(await this.acquireThrottle(event))) return;

      const [organization, project, recipients] = await Promise.all([
        this.organizationRepository.findById(event.organizationId),
        this.projectRepository.findByIdAndOrganization(
          event.projectId,
          event.organizationId,
        ),
        this.resolveOwnerEmails(event.organizationId),
      ]);

      if (!organization || !project) {
        this.logger.warn(
          {
            organizationId: event.organizationId,
            projectId: event.projectId,
          },
          'Skipping error alert because the organization or project no longer exists',
        );
        return;
      }

      if (recipients.length === 0) {
        this.logger.warn(
          { organizationId: event.organizationId },
          'Skipping error alert because the organization has no owner with an email address',
        );
        return;
      }

      const email = buildErrorAlertEmail({
        organizationName: organization.name,
        projectName: project.name,
        service: event.service,
        level: event.level,
        message: event.message,
        classification: event.classification,
        confidence: event.confidence,
        eventId: event.eventId,
        detectedAt: event.detectedAt,
        source: event.source,
        dashboardUrl: this.dashboardUrl,
      });

      const results = await Promise.allSettled(
        recipients.map((to) => this.mailService.send({ to, ...email })),
      );
      const failed = results.filter(
        (result) => result.status === 'rejected',
      ).length;

      if (failed > 0) {
        this.logger.error(
          {
            organizationId: event.organizationId,
            projectId: event.projectId,
            failed,
            total: recipients.length,
          },
          'One or more error alert emails failed to send',
        );
        return;
      }

      this.logger.info(
        {
          organizationId: event.organizationId,
          projectId: event.projectId,
          recipients: recipients.length,
          source: event.source,
        },
        'Error alert email sent to organization owner',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        {
          organizationId: event.organizationId,
          projectId: event.projectId,
          reason,
        },
        'Failed to send error alert email',
      );
    }
  }

  /**
   * One alert per project per cooldown window. Redis is used because Kafka can
   * deliver the same event more than once and because a single error burst can
   * contain thousands of classified messages.
   */
  private async acquireThrottle(event: ErrorDetectedEvent): Promise<boolean> {
    if (this.cooldownSeconds <= 0) return true;

    const key = `${THROTTLE_KEY_PREFIX}:${event.organizationId}:${event.projectId}`;

    try {
      const result = await this.redis.set(
        key,
        String(Date.now()),
        'EX',
        this.cooldownSeconds,
        'NX',
      );

      if (result !== 'OK') {
        this.logger.debug(
          {
            organizationId: event.organizationId,
            projectId: event.projectId,
            cooldownSeconds: this.cooldownSeconds,
          },
          'Error alert suppressed by cooldown',
        );
        return false;
      }

      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // Fail closed: an unavailable throttle must not turn an error burst into
      // an email burst.
      this.logger.warn(
        {
          organizationId: event.organizationId,
          projectId: event.projectId,
          reason,
        },
        'Error alert skipped because the throttle could not be acquired',
      );
      return false;
    }
  }

  private async resolveOwnerEmails(organizationId: string): Promise<string[]> {
    const members =
      await this.memberRepository.findByOrganizationId(organizationId);
    const ownerIds = members
      .filter((member) => member.role === 'OWNER')
      .map((member) => member.userId);

    if (ownerIds.length === 0) return [];

    const users = await Promise.all(
      ownerIds.map((userId) => this.usersService.findById(userId)),
    );

    const emails: string[] = [];
    for (const user of users) {
      if (user && !user.deletedAt && user.email) {
        emails.push(user.email);
      }
    }

    return [...new Set(emails)];
  }
}
