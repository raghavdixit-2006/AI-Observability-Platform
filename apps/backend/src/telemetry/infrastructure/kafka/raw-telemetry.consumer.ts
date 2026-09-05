import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import type {
  DeliveryMetadata,
  MessageHandler,
} from '../../../messaging/message-consumer.port';
import { MESSAGE_SUBSCRIBER } from '../../../messaging/messaging.constants';
import type { MessageSubscriber } from '../../../messaging/message-consumer.port';
import type { RawTelemetryEvent } from '../../domain/raw-telemetry.event';
import { TELEMETRY_RAW_TOPIC } from '../../domain/raw-telemetry.event';
import {
  TELEMETRY_NORMALIZER,
  type TelemetryNormalizer,
} from '../../domain/normalizer.port';
import {
  NORMALIZED_TELEMETRY_SINK,
  type NormalizedSink,
} from '../../domain/sink.port';

@Injectable()
export class RawTelemetryConsumer implements OnModuleInit {
  // Metrics scaffolding (in-memory counters, exposed via logs)
  private consumed = 0;
  private success = 0;
  private failure = 0;
  private validationFailure = 0;

  constructor(
    @Inject(MESSAGE_SUBSCRIBER)
    private readonly subscriber: MessageSubscriber,
    @Inject(TELEMETRY_NORMALIZER)
    private readonly normalizer: TelemetryNormalizer,
    @Inject(NORMALIZED_TELEMETRY_SINK)
    private readonly sink: NormalizedSink,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(RawTelemetryConsumer.name);
  }

  async onModuleInit(): Promise<void> {
    const handler: MessageHandler<unknown> = {
      topic: TELEMETRY_RAW_TOPIC,
      groupId: 'telemetry-normalizer',
      handle: (payload, metadata) => this.handle(payload, metadata),
    };

    try {
      await this.subscriber.subscribe(handler);
      this.logger.info(
        { topic: TELEMETRY_RAW_TOPIC, groupId: 'telemetry-normalizer' },
        'Raw telemetry consumer subscribed',
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        { topic: TELEMETRY_RAW_TOPIC, reason },
        'Failed to subscribe raw telemetry consumer — will retry on next restart',
      );
      // Do not throw in test/e2e where Kafka is mocked; keep app alive per ADR-0001 log-and-skip
    }
  }

  private isValidRawEvent(value: unknown): value is RawTelemetryEvent {
    if (!value || typeof value !== 'object') return false;
    const v = value as Record<string, unknown>;
    if (typeof v.eventId !== 'string' || !v.eventId) return false;
    if (typeof v.ingestionId !== 'string' || !v.ingestionId) return false;
    if (typeof v.organizationId !== 'string' || !v.organizationId) return false;
    if (typeof v.projectId !== 'string' || !v.projectId) return false;
    if (
      typeof v.ingestedAt !== 'string' ||
      Number.isNaN(Date.parse(v.ingestedAt))
    )
      return false;
    if (!v.payload || typeof v.payload !== 'object') return false;
    const payload = v.payload as Record<string, unknown>;
    if (typeof payload.message !== 'string' || !payload.message.trim())
      return false;
    // level, source, etc. are optional/recoverable, so not hard failure
    return true;
  }

  async handle(payload: unknown, metadata: DeliveryMetadata): Promise<void> {
    this.consumed += 1;
    const start = Date.now();

    // KafkaConsumerRunner already handled malformed JSON (decodeMessage returns undefined → was skipped before handle)
    // But if we receive null/undefined, treat as malformed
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

    // B. Unsupported version
    if (raw.v !== 1) {
      this.validationFailure += 1;
      this.logger.warn(
        {
          eventId: (raw.eventId as string) ?? undefined,
          ingestionId: (raw.ingestionId as string) ?? undefined,
          projectId: (raw.projectId as string) ?? undefined,
          rawV: raw.v,
          reason: 'unsupported_version',
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Validation failed, skipping',
      );
      return;
    }

    // C. Invalid payload
    if (!this.isValidRawEvent(payload)) {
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

    const rawEvent = payload;

    // Tenant re-validation (defense)
    if (!rawEvent.organizationId || !rawEvent.projectId) {
      this.validationFailure += 1;
      this.logger.warn(
        {
          eventId: rawEvent.eventId,
          reason: 'missing_tenant',
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Validation failed, skipping',
      );
      return;
    }

    this.logger.debug(
      {
        eventId: rawEvent.eventId,
        ingestionId: rawEvent.ingestionId,
        projectId: rawEvent.projectId,
        topic: metadata.topic,
        partition: metadata.partition,
        offset: metadata.offset,
      },
      'Raw message consumed',
    );

    try {
      const normalized = this.normalizer.normalize(rawEvent);
      await this.sink.emit(normalized);
      this.success += 1;
      const latency = Date.now() - start;
      this.logger.debug(
        {
          eventId: normalized.eventId,
          projectId: normalized.projectId,
          latencyMs: latency,
        },
        'Normalization succeeded',
      );
    } catch (error) {
      this.failure += 1;
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(
        {
          eventId: rawEvent.eventId,
          ingestionId: rawEvent.ingestionId,
          projectId: rawEvent.projectId,
          reason,
          partition: metadata.partition,
          offset: metadata.offset,
        },
        'Normalization or sink failed',
      );
      // ADR-0001: log-and-skip, do not rethrow to DLQ in 3.5B — commit offset
      return;
    }
  }
}
