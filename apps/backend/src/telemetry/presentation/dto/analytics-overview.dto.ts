import type {
  AnalyticsOverview,
  AnalyticsServiceBreakdown,
  AnalyticsTimelineBucket,
} from '../../domain/analytics.repository.port';

export class AnalyticsLevelsDto {
  debug!: number;
  info!: number;
  warn!: number;
  error!: number;
  fatal!: number;
}

export class AnalyticsServiceDto {
  service!: string;
  count!: number;
  errorCount!: number;
}

export class AnalyticsTimelineDto {
  timestamp!: string;
  count!: number;
  errorCount!: number;
}

export class AnalyticsOverviewDto {
  from!: string;
  to!: string;
  totalLogs!: number;
  levels!: AnalyticsLevelsDto;
  errorRate!: number;
  services!: AnalyticsServiceDto[];
  timeline!: AnalyticsTimelineDto[];

  static fromDomain(domain: AnalyticsOverview): AnalyticsOverviewDto {
    const dto = new AnalyticsOverviewDto();
    dto.from = domain.from.toISOString();
    dto.to = domain.to.toISOString();
    dto.totalLogs = domain.totalLogs;
    dto.levels = { ...domain.levels };
    dto.errorRate = domain.errorRate;
    dto.services = domain.services.map((s: AnalyticsServiceBreakdown) => ({
      service: s.service,
      count: s.count,
      errorCount: s.errorCount,
    }));
    dto.timeline = domain.timeline.map((b: AnalyticsTimelineBucket) => ({
      timestamp: b.timestamp.toISOString(),
      count: b.count,
      errorCount: b.errorCount,
    }));
    return dto;
  }
}
