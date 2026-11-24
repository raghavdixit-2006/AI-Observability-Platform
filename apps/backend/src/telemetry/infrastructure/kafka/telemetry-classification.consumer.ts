import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type {
  DeliveryMetadata,
  MessageHandler,
  MessageSubscriber,
} from '../../../messaging/message-consumer.port';
import { MESSAGE_SUBSCRIBER } from '../../../messaging/messaging.constants';
import { ErrorNotificationService } from '../../../notifications/application/error-notification.service';
import type { NormalizedTelemetryEvent } from '../../domain/normalized-telemetry.event';
import { TELEMETRY_NORMALIZED_TOPIC } from '../../domain/normalized-telemetry.event';
import {
  TELEMETRY_CLASSIFIER,
  type TelemetryClassifier,
} from '../../domain/telemetry-classifier.port';
import {
  TELEMETRY_CLASSIFICATION_REPOSITORY,
  type TelemetryClassificationRepository,
} from '../../domain/telemetry-classification.repository.port';

@Injectable()
export class TelemetryClassificationConsumer implements OnModuleInit {
  private consumed = 0;
  private success = 0;
  private failure = 0;
  private skipped = 0;
  private validationFailure = 0;

  constructor(
    @Inject(MESSAGE_SUBSCRIBER)
    private readonly subscriber: MessageSubscriber,
    @Inject(TELEMETRY_CLASSIFIER)
    private readonly classifier: TelemetryClassifier,
    @Inject(TELEMETRY_CLASSIFICATION_REPOSITORY)
    private readonly classificationRepo: TelemetryClassificationRepository,
    private readonly errorNotificationService: ErrorNotificationService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(TelemetryClassificationConsumer.name);
  }

  async onModuleInit(): Promise<void> {
    const handler: MessageHandler<unknown> = {
      topic: TELEMETRY_NORMALIZED_TOPIC,
      groupId: 'telemetry-classifier',
      handle: (payload, metadata) => this.handle(payload, metadata),
    };

    try {
      await this.subscriber.subscribe(handler);
      this.logger.info(
        { topic: TELEMETRY_NORMALIZED_TOPIC, groupId: 'telemetry-classifier' },
        'Telemetry classification consumer subscribed',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        { topic: TELEMETRY_NORMALIZED_TOPIC, reason },
        'Failed to subscribe classification consumer — will retry on restart',
      );
    }
  }

  private isValidNormalizedEvent(
    value: unknown,
  ): value is NormalizedTelemetryEvent {
    if (!value || typeof value !== 'object') return false;
    const v = value as Record<string, unknown>;
    if (typeof v.eventId !== 'string' || !v.eventId) return false;
    if (typeof v.organizationId !== 'string' || !v.organizationId) return false;
    if (typeof v.projectId !== 'string' || !v.projectId) return false;
    if (typeof v.message !== 'string') return false;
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
          projectId: raw.projectId as string | undefined,
          rawV: raw.v,
          reason: 'unsupported_version',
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
          projectId: (raw.projectId as string) ?? undefined,
          reason: 'invalid_payload',
        },
        'Validation failed, skipping',
      );
      return;
    }

    const event = payload;

    // Check for empty, whitespace-only, or normalized empty placeholder messages
    const trimmed = event.message.trim();
    if (!trimmed || trimmed === '(empty)') {
      this.skipped += 1;
      this.logger.debug(
        {
          eventId: event.eventId,
          projectId: event.projectId,
          reason: 'skipped_empty_message',
        },
        'Telemetry classification skipped for empty message',
      );
      return;
    }

    try {
      const classification = await this.classifier.classify(event.message);

      // Persist solely to PostgreSQL telemetry_classifications
      await this.classificationRepo.create({
        organizationId: event.organizationId,
        projectId: event.projectId,
        eventId: event.eventId,
        modelName: classification.modelName,
        modelVersion: classification.modelVersion,
        classification: classification.label,
        isError: classification.isError,
        confidence: classification.confidence,
        latencyMs: classification.latencyMs,
        classifiedAt: new Date(classification.classifiedAt),
      });

      this.success += 1;
      const totalLatency = Date.now() - start;
      this.logger.debug(
        {
          eventId: event.eventId,
          projectId: event.projectId,
          classification: classification.label,
          confidence: classification.confidence,
          totalLatencyMs: totalLatency,
        },
        'Classification succeeded and persisted',
      );

      // Alert delivery is best-effort: it must not delay or fail classification.
      if (classification.isError) {
        void this.errorNotificationService
          .notify({
            organizationId: event.organizationId,
            projectId: event.projectId,
            eventId: event.eventId,
            service: event.source.service,
            level: event.level,
            message: event.message,
            classification: classification.label,
            confidence: classification.confidence,
            detectedAt: classification.classifiedAt,
            source: 'ingestion',
          })
          .catch((error: unknown) => {
            const reason =
              error instanceof Error ? error.message : String(error);
            this.logger.error(
              { eventId: event.eventId, reason },
              'Error alert notification failed',
            );
          });
      }
    } catch (error) {
      this.failure += 1;
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        {
          eventId: event.eventId,
          projectId: event.projectId,
          organizationId: event.organizationId,
          reason,
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Telemetry classification failed — skipping (ADR-0001)',
      );
      // ADR-0001: log-and-skip. Do not rethrow; primary persistence is unaffected.
    }
  }

  getMetrics() {
    return {
      consumed: this.consumed,
      success: this.success,
      failure: this.failure,
      skipped: this.skipped,
      validationFailure: this.validationFailure,
    };
  }
}
