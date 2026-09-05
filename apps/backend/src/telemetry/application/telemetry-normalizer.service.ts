import { Injectable } from '@nestjs/common';
import type { RawTelemetryEvent } from '../domain/raw-telemetry.event';
import type { NormalizedTelemetryEvent } from '../domain/normalized-telemetry.event';
import type { TelemetryNormalizer } from '../domain/normalizer.port';

@Injectable()
export class DefaultTelemetryNormalizer implements TelemetryNormalizer {
  normalize(raw: RawTelemetryEvent): NormalizedTelemetryEvent {
    // Tenant is non-recoverable — preserve only from envelope
    const organizationId = String(raw.organizationId).trim();
    const projectId = String(raw.projectId).trim();
    if (!organizationId || !projectId) {
      throw new Error('missing tenant');
    }

    const ingestedAt = this.normalizeIngestedAt(raw.ingestedAt);
    const timestamp = this.normalizeTimestamp(raw.timestamp, ingestedAt);
    const level = this.normalizeLevel(
      (raw.payload as unknown as { level?: unknown })?.level,
    );
    const message = this.normalizeMessage(
      (raw.payload as unknown as { message?: unknown })?.message,
    );
    const service = this.normalizeService(raw.source?.service);
    const traceId = this.normalizeTraceId(
      (raw.payload as unknown as { traceId?: unknown })?.traceId,
    );
    const spanId = this.normalizeSpanId(
      (raw.payload as unknown as { spanId?: unknown })?.spanId,
    );
    const attributes = this.normalizeAttributes(
      (raw.payload as unknown as { attributes?: unknown })?.attributes,
    );

    const normalizedAt = new Date().toISOString();

    return {
      eventId: String(raw.eventId),
      ingestionId: String(raw.ingestionId),
      organizationId,
      projectId,
      timestamp,
      ingestedAt,
      normalizedAt,
      source: {
        service,
        ...(raw.source?.ip ? { ip: String(raw.source.ip) } : {}),
        collector: 'api',
      },
      level,
      message,
      ...(traceId ? { traceId } : {}),
      ...(spanId ? { spanId } : {}),
      ...(attributes ? { attributes } : {}),
      v: 1,
    };
  }

  private normalizeIngestedAt(value: unknown): string {
    if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
      return new Date(value).toISOString();
    }
    // Fallback to now if ingestedAt is invalid (should never happen)
    return new Date().toISOString();
  }

  private normalizeTimestamp(
    clientTimestamp: unknown,
    ingestedAt: string,
  ): string {
    if (typeof clientTimestamp !== 'string') return ingestedAt;
    const parsed = Date.parse(clientTimestamp);
    if (Number.isNaN(parsed)) return ingestedAt;
    const ingested = Date.parse(ingestedAt);
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    const fiveMinutes = 5 * 60 * 1000;
    if (parsed < ingested - sevenDays || parsed > ingested + fiveMinutes) {
      return ingestedAt;
    }
    return new Date(parsed).toISOString();
  }

  private normalizeLevel(value: unknown): NormalizedTelemetryEvent['level'] {
    if (typeof value !== 'string') return 'info';
    const low = value.toLowerCase().trim();
    switch (low) {
      case 'debug':
        return 'debug';
      case 'info':
        return 'info';
      case 'warn':
      case 'warning':
        return 'warn';
      case 'error':
        return 'error';
      case 'fatal':
      case 'critical':
      case 'panic':
        return 'fatal';
      default:
        return 'info';
    }
  }

  private normalizeMessage(value: unknown): string {
    if (typeof value !== 'string') return '(empty)';
    const trimmed = value.trim();
    if (!trimmed) return '(empty)';
    if (trimmed.length <= 4096) return trimmed;
    return trimmed.slice(0, 4096 - 12) + '…[truncated]';
  }

  private normalizeService(value: unknown): string {
    if (typeof value !== 'string') return 'unknown';
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return 'unknown';
    const replaced = trimmed.replace(/[^a-z0-9-_]/g, '-');
    return replaced.slice(0, 64) || 'unknown';
  }

  private normalizeTraceId(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (
      !/^[0-9a-fA-F-]{1,64}$/.test(trimmed) &&
      !/^[0-9a-fA-F-]{1,64}-[0-9a-fA-F-]+$/.test(trimmed)
    ) {
      // Allow hex with dashes, but design says [0-9a-fA-F-]{1,64}, so we accept that
      // For simplicity, allow hex-dash 1-64
      if (!/^[0-9a-fA-F-]{1,64}$/.test(trimmed)) return undefined;
    }
    return trimmed.toLowerCase().slice(0, 64);
  }

  private normalizeSpanId(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (
      !/^[0-9a-fA-F-]{1,64}$/.test(trimmed) &&
      !/^[0-9a-fA-F-]{1,64}-[0-9a-fA-F-]+$/.test(trimmed)
    ) {
      if (!/^[0-9a-fA-F-]{1,64}$/.test(trimmed)) return undefined;
    }
    return trimmed.toLowerCase().slice(0, 64);
  }

  private normalizeAttributes(
    value: unknown,
  ): Record<string, unknown> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return undefined;
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    if (keys.length === 0) return undefined;

    const limitedKeys = keys.slice(0, 50);
    const result: Record<string, unknown> = {};

    for (const rawKey of limitedKeys) {
      const key = String(rawKey).trim();
      if (!key) continue;
      if (key === '__proto__' || key === 'constructor') continue;
      const trimmedKey = key.slice(0, 128);
      if (!trimmedKey) continue;

      // Rename spoofed tenant keys
      let finalKey = trimmedKey;
      if (
        trimmedKey === 'organizationId' ||
        trimmedKey === 'projectId' ||
        trimmedKey === 'apiKeyId'
      ) {
        finalKey = `_original_${trimmedKey}`;
      }

      const rawVal = obj[rawKey];
      let normalizedVal: unknown;
      if (typeof rawVal === 'string') {
        normalizedVal = rawVal.slice(0, 1024);
      } else if (typeof rawVal === 'number') {
        if (!Number.isFinite(rawVal)) continue;
        normalizedVal = rawVal;
      } else if (typeof rawVal === 'boolean') {
        normalizedVal = rawVal;
      } else if (rawVal === null) {
        normalizedVal = null;
      } else if (typeof rawVal === 'object') {
        try {
          const str = JSON.stringify(rawVal);
          normalizedVal = str.slice(0, 1024);
        } catch {
          continue;
        }
      } else {
        continue;
      }

      if (normalizedVal === undefined) continue;
      result[finalKey] = normalizedVal;
    }

    if (Object.keys(result).length === 0) return undefined;
    return result;
  }
}
