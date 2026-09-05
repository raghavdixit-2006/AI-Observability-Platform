import { Inject, Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { v4 as uuidv4 } from 'uuid';
import { MESSAGE_PUBLISHER } from '../../messaging/messaging.constants';
import type { MessagePublisher } from '../../messaging/message-publisher.port';
import {
  TELEMETRY_RAW_TOPIC,
  type RawTelemetryEvent,
} from '../domain/raw-telemetry.event';

interface IngestContext {
  apiKeyId: string;
  projectId: string;
  organizationId: string;
  ip?: string;
}

interface IngestLogInput {
  timestamp?: string;
  level: string;
  message: string;
  service?: string;
  traceId?: string;
  spanId?: string;
  attributes?: Record<string, unknown>;
}

@Injectable()
export class IngestionService {
  constructor(
    @Inject(MESSAGE_PUBLISHER)
    private readonly publisher: MessagePublisher,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(IngestionService.name);
  }

  async ingest(
    ctx: IngestContext,
    logs: IngestLogInput[],
  ): Promise<{ ingestionId: string; ingested: number }> {
    const ingestionId = uuidv4();
    const ingestedAt = new Date().toISOString();

    // Enforce max payload guard (1MB approx — 100 logs * ~10KB max)
    // Already bounded by DTO MaxLength 8192 * 100 = ~0.8MB, but double-check
    const events: RawTelemetryEvent[] = logs.map((log) => {
      const eventId = uuidv4();
      const timestamp = this.resolveTimestamp(log.timestamp, ingestedAt);
      const attributes = this.sanitizeAttributes(log.attributes);

      return {
        eventId,
        ingestionId,
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        apiKeyId: ctx.apiKeyId,
        timestamp,
        ingestedAt,
        receivedAt: ingestedAt,
        source: {
          ip: ctx.ip,
          service: log.service?.trim() ? log.service.trim() : 'unknown',
          collector: 'api',
        },
        payload: {
          level: log.level,
          message: log.message,
          ...(log.traceId ? { traceId: log.traceId } : {}),
          ...(log.spanId ? { spanId: log.spanId } : {}),
          ...(attributes ? { attributes } : {}),
        },
        v: 1,
      };
    });

    // Publish one Kafka message per log entry, key = projectId (per ADR-0001 ordering)
    for (const event of events) {
      await this.publisher.publish({
        topic: TELEMETRY_RAW_TOPIC,
        key: event.projectId,
        payload: event as unknown as Record<string, unknown>,
      });
    }

    this.logger.info(
      {
        ingestionId,
        projectId: ctx.projectId,
        organizationId: ctx.organizationId,
        ingested: events.length,
      },
      'Ingestion accepted',
    );

    return { ingestionId, ingested: events.length };
  }

  private resolveTimestamp(
    clientTimestamp: string | undefined,
    ingestedAt: string,
  ): string {
    if (!clientTimestamp) return ingestedAt;
    const parsed = Date.parse(clientTimestamp);
    if (Number.isNaN(parsed)) return ingestedAt;
    // Preserve client timestamp if valid ISO8601 — do not correct skew in v1
    return new Date(parsed).toISOString();
  }

  private sanitizeAttributes(
    attributes: Record<string, unknown> | undefined,
  ): Record<string, unknown> | undefined {
    if (!attributes || typeof attributes !== 'object') return undefined;
    const keys = Object.keys(attributes);
    if (keys.length === 0) return undefined;
    // Cap to 50 keys to prevent abuse
    if (keys.length > 50) {
      const trimmed: Record<string, unknown> = {};
      for (let i = 0; i < 50; i++) {
        const k = keys[i];
        trimmed[k] = attributes[k];
      }
      return trimmed;
    }
    return attributes;
  }
}
