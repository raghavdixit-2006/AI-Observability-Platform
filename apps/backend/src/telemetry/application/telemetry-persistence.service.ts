import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { PROJECT_REPOSITORY } from '../../projects/domain/project.repository.port';
import type { ProjectRepository } from '../../projects/domain/project.repository.port';
import type { NormalizedTelemetryEvent } from '../domain/normalized-telemetry.event';
import {
  TELEMETRY_EVENT_REPOSITORY,
  type TelemetryEventRepository,
} from '../domain/telemetry-event.repository.port';

@Injectable()
export class TelemetryPersistenceService {
  constructor(
    @Inject(TELEMETRY_EVENT_REPOSITORY)
    private readonly telemetryRepo: TelemetryEventRepository,
    @Inject(PROJECT_REPOSITORY)
    private readonly projectRepo: ProjectRepository,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(TelemetryPersistenceService.name);
  }

  async persist(
    event: NormalizedTelemetryEvent,
  ): Promise<{ persisted: boolean; duplicate: boolean }> {
    // Validate persistence invariants (defense in depth, even though normalizer already validated)
    if (
      !event.organizationId ||
      !event.projectId ||
      !event.eventId ||
      !event.ingestionId
    ) {
      throw new Error('missing tenant identity');
    }
    if (!event.timestamp || Number.isNaN(Date.parse(event.timestamp))) {
      throw new Error('invalid timestamp');
    }
    if (!event.ingestedAt || Number.isNaN(Date.parse(event.ingestedAt))) {
      throw new Error('invalid ingestedAt');
    }
    if (!event.level || !event.message || !event.source?.service) {
      throw new Error('missing required normalized fields');
    }

    // Verify project belongs to organization (invariant)
    const project = await this.projectRepo.findByIdAndOrganization(
      event.projectId,
      event.organizationId,
    );
    if (!project) {
      throw new Error('project not found in organization');
    }

    try {
      await this.telemetryRepo.create({
        organizationId: event.organizationId,
        projectId: event.projectId,
        eventId: event.eventId,
        ingestionId: event.ingestionId,
        timestamp: new Date(event.timestamp),
        ingestedAt: new Date(event.ingestedAt),
        level: event.level,
        message: event.message,
        service: event.source.service,
        traceId: event.traceId ?? null,
        spanId: event.spanId ?? null,
        attributes: event.attributes ?? {},
      });

      this.logger.debug(
        {
          eventId: event.eventId,
          projectId: event.projectId,
          organizationId: event.organizationId,
        },
        'Telemetry persisted',
      );

      return { persisted: true, duplicate: false };
    } catch (error) {
      const code = (error as { code?: string }).code;
      const msg = error instanceof Error ? error.message : String(error);
      if (
        code === '23505' ||
        msg.includes('duplicate') ||
        msg.includes('already exists')
      ) {
        // Idempotent duplicate — treat as success
        this.logger.debug(
          { eventId: event.eventId, projectId: event.projectId },
          'Duplicate telemetry event — already persisted',
        );
        return { persisted: false, duplicate: true };
      }
      // Other DB errors propagate as processing_failure
      throw error;
    }
  }
}
