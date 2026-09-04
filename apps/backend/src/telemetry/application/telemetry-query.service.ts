import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  TELEMETRY_EVENT_REPOSITORY,
  type TelemetryEventRepository,
  type TelemetryQuery,
} from '../domain/telemetry-event.repository.port';
import { decodeCursor, encodeCursor } from './cursor';
import { TelemetryEventDto } from '../presentation/dto/telemetry-event.dto';

const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface RawQuery {
  from?: string;
  to?: string;
  level?: string;
  service?: string;
  traceId?: string;
  spanId?: string;
  search?: string;
  cursor?: string;
  limit?: number | string;
}

@Injectable()
export class TelemetryQueryService {
  constructor(
    @Inject(TELEMETRY_EVENT_REPOSITORY)
    private readonly repo: TelemetryEventRepository,
  ) {}

  async query(
    organizationId: string,
    projectId: string,
    raw: RawQuery,
  ): Promise<{ data: TelemetryEventDto[]; nextCursor: string | null }> {
    const {
      from,
      to,
      level,
      service,
      traceId,
      spanId,
      search,
      cursor: cursorStr,
      limit: rawLimit,
    } = raw;

    // Validate cursor early (do not leak DB errors)
    let cursor: { timestamp: string; id: string } | undefined;
    if (cursorStr) {
      try {
        cursor = decodeCursor(cursorStr);
      } catch {
        throw new BadRequestException('Invalid cursor');
      }
    }

    // Validate limit
    let limit = DEFAULT_LIMIT;
    if (rawLimit !== undefined) {
      const parsed = typeof rawLimit === 'string' ? Number(rawLimit) : rawLimit;
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
        throw new BadRequestException(`limit must be integer 1-${MAX_LIMIT}`);
      }
      limit = parsed;
    }

    // Validate search/service lengths (already via DTO MaxLength, but double-check for service layer)
    if (search && search.length > 256) {
      throw new BadRequestException('search too long');
    }
    if (service && service.length > 64) {
      throw new BadRequestException('service too long');
    }
    if (traceId && traceId.length > 128) {
      throw new BadRequestException('traceId too long');
    }
    if (spanId && spanId.length > 128) {
      throw new BadRequestException('spanId too long');
    }

    // Time range handling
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
      if (Number.isNaN(fromDate.getTime())) {
        throw new BadRequestException('Invalid from timestamp');
      }
    } else if (!from && to) {
      toDate = new Date(to);
      if (Number.isNaN(toDate.getTime())) {
        throw new BadRequestException('Invalid to timestamp');
      }
      fromDate = new Date(toDate.getTime() - DEFAULT_WINDOW_MS);
    } else {
      toDate = now;
      fromDate = new Date(now.getTime() - DEFAULT_WINDOW_MS);
    }

    if (fromDate.getTime() >= toDate.getTime()) {
      throw new BadRequestException('from must be before to');
    }
    if (toDate.getTime() - fromDate.getTime() > MAX_WINDOW_MS) {
      throw new BadRequestException('Time range must not exceed 30 days');
    }

    const query: TelemetryQuery = {
      from: fromDate,
      to: toDate,
      level: level?.trim() ? level.trim().toLowerCase() : undefined,
      service: service?.trim() ? service.trim() : undefined,
      traceId: traceId?.trim() || undefined,
      spanId: spanId?.trim() || undefined,
      search: search?.trim() || undefined,
      cursor,
      limit,
    };

    const rows = await this.repo.findMany(organizationId, projectId, query);

    // Pagination: fetch limit+1, then slice
    let nextCursor: string | null = null;
    let data = rows;
    if (rows.length > limit) {
      data = rows.slice(0, limit);
      const last = data[data.length - 1];
      nextCursor = encodeCursor({
        timestamp: last.timestamp.toISOString(),
        id: last.id,
      });
    }

    return {
      data: data.map((e) => TelemetryEventDto.fromEntity(e)),
      nextCursor,
    };
  }
}
