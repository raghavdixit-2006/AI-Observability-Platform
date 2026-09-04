import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  TELEMETRY_ANALYTICS_REPOSITORY,
  type TelemetryAnalyticsRepository,
} from '../domain/analytics.repository.port';
import { AnalyticsOverviewDto } from '../presentation/dto/analytics-overview.dto';

const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days, same as 4.0
const DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface RawAnalyticsQuery {
  from?: string;
  to?: string;
}

@Injectable()
export class TelemetryAnalyticsService {
  constructor(
    @Inject(TELEMETRY_ANALYTICS_REPOSITORY)
    private readonly repo: TelemetryAnalyticsRepository,
  ) {}

  async getOverview(
    organizationId: string,
    projectId: string,
    raw: RawAnalyticsQuery,
  ): Promise<AnalyticsOverviewDto> {
    const { from, to } = raw;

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

    const overview = await this.repo.getOverview(organizationId, projectId, {
      from: fromDate,
      to: toDate,
    });

    return AnalyticsOverviewDto.fromDomain(overview);
  }
}
