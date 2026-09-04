import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  ANOMALY_REPOSITORY,
  type AnomalyRepository,
} from '../domain/anomaly.repository.port';
import { AnomalyPersistenceService } from './anomaly-persistence.service';
import { decodeCursor, encodeCursor } from './cursor';
import type { PersistedAnomaly } from '../domain/anomaly.entity';
import { selectBucketInterval } from './anomaly-utils';

const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export interface RawAnomalyListQuery {
  from?: string;
  to?: string;
  metric?: string;
  severity?: string;
  direction?: string;
  cursor?: string;
  limit?: number | string;
}

@Injectable()
export class AnomalyQueryService {
  constructor(
    @Inject(ANOMALY_REPOSITORY)
    private readonly repo: AnomalyRepository,
    private readonly persistenceService: AnomalyPersistenceService,
  ) {}

  async list(
    organizationId: string,
    projectId: string,
    raw: RawAnomalyListQuery,
  ): Promise<{
    items: PersistedAnomaly[];
    nextCursor: string | null;
    from: string;
    to: string;
    bucketSize: string;
  }> {
    const {
      from,
      to,
      metric,
      severity,
      direction,
      cursor: cursorStr,
      limit: rawLimit,
    } = raw;

    let cursor: { timestamp: string; id: string } | undefined;
    if (cursorStr) {
      try {
        cursor = decodeCursor(cursorStr);
      } catch {
        throw new BadRequestException('Invalid cursor');
      }
    }

    let limit = DEFAULT_LIMIT;
    if (rawLimit !== undefined) {
      const parsed = typeof rawLimit === 'string' ? Number(rawLimit) : rawLimit;
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
        throw new BadRequestException(`limit must be integer 1-${MAX_LIMIT}`);
      }
      limit = parsed;
    }

    const now = new Date();
    let fromDate: Date;
    let toDate: Date;

    if (from && to) {
      fromDate = new Date(from);
      toDate = new Date(to);
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        throw new BadRequestException('Invalid from/to timestamp');
      }
    } else if (from && !to) {
      fromDate = new Date(from);
      toDate = now;
      if (Number.isNaN(fromDate.getTime()))
        throw new BadRequestException('Invalid from timestamp');
    } else if (!from && to) {
      toDate = new Date(to);
      if (Number.isNaN(toDate.getTime()))
        throw new BadRequestException('Invalid to timestamp');
      fromDate = new Date(toDate.getTime() - DEFAULT_WINDOW_MS);
    } else {
      toDate = now;
      fromDate = new Date(now.getTime() - DEFAULT_WINDOW_MS);
    }

    if (fromDate.getTime() >= toDate.getTime())
      throw new BadRequestException('from must be before to');
    if (toDate.getTime() - fromDate.getTime() > MAX_WINDOW_MS)
      throw new BadRequestException('Time range must not exceed 30 days');

    const bucketSize = selectBucketInterval(
      toDate.getTime() - fromDate.getTime(),
    ).bucketSize;

    // Ensure anomalies are persisted for this window (idempotent)
    await this.persistenceService.detectAndPersist(
      organizationId,
      projectId,
      fromDate.toISOString(),
      toDate.toISOString(),
    );

    const rows = await this.repo.listByProject(organizationId, projectId, {
      from: fromDate,
      to: toDate,
      metric: metric?.trim() ? metric.trim().toLowerCase() : undefined,
      severity: severity?.trim() ? severity.trim().toLowerCase() : undefined,
      direction: direction?.trim() ? direction.trim().toLowerCase() : undefined,
      cursor,
      limit,
    });

    let nextCursor: string | null = null;
    let items = rows;
    if (rows.length > limit) {
      items = rows.slice(0, limit);
      const last = items[items.length - 1];
      nextCursor = encodeCursor({
        timestamp: last.timestamp.toISOString(),
        id: last.id,
      });
    }

    return {
      items,
      nextCursor,
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      bucketSize,
    };
  }
}
