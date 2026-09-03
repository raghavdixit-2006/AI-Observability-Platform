import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type {
  DeliveryMetadata,
  MessageHandler,
} from '../../../messaging/message-consumer.port';
import { MESSAGE_SUBSCRIBER } from '../../../messaging/messaging.constants';
import type { MessageSubscriber } from '../../../messaging/message-consumer.port';
import type { NormalizedTelemetryEvent } from '../../domain/normalized-telemetry.event';
import { TELEMETRY_NORMALIZED_TOPIC } from '../../domain/normalized-telemetry.event';
import { TelemetryPersistenceService } from '../../application/telemetry-persistence.service';

@Injectable()
export class NormalizedTelemetryConsumer implements OnModuleInit {
  private consumed = 0;
  private success = 0;
  private failure = 0;
  private validationFailure = 0;

  constructor(
    @Inject(MESSAGE_SUBSCRIBER)
    private readonly subscriber: MessageSubscriber,
    private readonly persistenceService: TelemetryPersistenceService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(NormalizedTelemetryConsumer.name);
  }

  async onModuleInit(): Promise<void> {
    const handler: MessageHandler<unknown> = {
      topic: TELEMETRY_NORMALIZED_TOPIC,
      groupId: 'telemetry-persistence',
      handle: (payload, metadata) => this.handle(payload, metadata),
    };

    try {
      await this.subscriber.subscribe(handler);
      this.logger.info(
        { topic: TELEMETRY_NORMALIZED_TOPIC, groupId: 'telemetry-persistence' },
        'Normalized telemetry consumer subscribed',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        { topic: TELEMETRY_NORMALIZED_TOPIC, reason },
        'Failed to subscribe normalized telemetry consumer — will retry on next restart',
      );
    }
  }

  private isValidNormalizedEvent(
    value: unknown,
  ): value is NormalizedTelemetryEvent {
    if (!value || typeof value !== 'object') return false;
    const v = value as Record<string, unknown>;
    if (typeof v.eventId !== 'string' || !v.eventId) return false;
    if (typeof v.ingestionId !== 'string' || !v.ingestionId) return false;
    if (typeof v.organizationId !== 'string' || !v.organizationId) return false;
    if (typeof v.projectId !== 'string' || !v.projectId) return false;
    if (
      typeof v.timestamp !== 'string' ||
      Number.isNaN(Date.parse(v.timestamp))
    )
      return false;
    if (
      typeof v.ingestedAt !== 'string' ||
      Number.isNaN(Date.parse(v.ingestedAt))
    )
      return false;
    if (typeof v.v !== 'number' || v.v !== 1) return false;
    if (
      typeof v.level !== 'string' ||
      !['debug', 'info', 'warn', 'error', 'fatal'].includes(v.level)
    )
      return false;
    if (typeof v.message !== 'string' || !v.message.trim()) return false;
    if (!v.source || typeof v.source !== 'object') return false;
    const src = v.source as Record<string, unknown>;
    if (typeof src.service !== 'string' || !src.service.trim()) return false;
    return true;
  }

  async handle(payload: unknown, metadata: DeliveryMetadata): Promise<void> {
    this.consumed += 1;
    const start = Date.now();

    if (payload === null || payload === undefined) {
      this.validationFailure += 1;
      this.logger.warn(
        {
          topic: metadata.topic,
          partition: metadata.partition,
          offset: metadata.offset,
          reason: 'malformed',
        },
        'Validation failed, skipping',
      );
      return;
    }

    const raw = payload as Record<string, unknown>;
    if (raw.v !== 1) {
      this.validationFailure += 1;
      this.logger.warn(
        {
          eventId: raw.eventId as string | undefined,
          ingestionId: raw.ingestionId as string | undefined,
          projectId: raw.projectId as string | undefined,
          rawV: raw.v,
          reason: 'unsupported_version',
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Validation failed, skipping',
      );
      return;
    }

    if (!this.isValidNormalizedEvent(payload)) {
      this.validationFailure += 1;
      this.logger.warn(
        {
          eventId: (raw.eventId as string) ?? undefined,
          ingestionId: (raw.ingestionId as string) ?? undefined,
          projectId: (raw.projectId as string) ?? undefined,
          reason: 'invalid_payload',
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Validation failed, skipping',
      );
      return;
    }

    const event = payload;

    this.logger.debug(
      {
        eventId: event.eventId,
        ingestionId: event.ingestionId,
        projectId: event.projectId,
        organizationId: event.organizationId,
        topic: metadata.topic,
        partition: metadata.partition,
        offset: metadata.offset,
      },
      'Normalized message consumed',
    );

    try {
      await this.persistenceService.persist(event);
      this.success += 1;
      const latency = Date.now() - start;
      this.logger.debug(
        {
          eventId: event.eventId,
          projectId: event.projectId,
          organizationId: event.organizationId,
          latencyMs: latency,
        },
        'Persistence succeeded',
      );
    } catch (error) {
      this.failure += 1;
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        {
          eventId: event.eventId,
          ingestionId: event.ingestionId,
          projectId: event.projectId,
          organizationId: event.organizationId,
          reason,
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Persistence failed',
      );
      // ADR-0001: log-and-skip, do not rethrow
      return;
    }
  }
}
