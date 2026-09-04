import type { Anomaly } from '../../domain/anomaly.types';

export class AnomalyDto {
  anomalyId!: string;
  timestamp!: string;
  metric!: string;
  value!: number;
  baselineMean!: number;
  baselineStdDev!: number;
  zScore!: number;
  direction!: string;
  severity!: string;
  reason!: string;

  static fromDomain(a: Anomaly): AnomalyDto {
    const dto = new AnomalyDto();
    dto.anomalyId = a.anomalyId;
    dto.timestamp = a.timestamp.toISOString();
    dto.metric = a.metric;
    dto.value = a.value;
    dto.baselineMean = a.baselineMean;
    dto.baselineStdDev = a.baselineStdDev;
    dto.zScore = a.zScore;
    dto.direction = a.direction;
    dto.severity = a.severity;
    dto.reason = a.reason;
    return dto;
  }
}

export class AnomalyOverviewDto {
  from!: string;
  to!: string;
  bucketSize!: string;
  anomalies!: AnomalyDto[];

  static fromDomain(domain: {
    from: string;
    to: string;
    bucketSize: string;
    anomalies: Anomaly[];
  }): AnomalyOverviewDto {
    const dto = new AnomalyOverviewDto();
    dto.from = domain.from;
    dto.to = domain.to;
    dto.bucketSize = domain.bucketSize;
    dto.anomalies = domain.anomalies.map((a) => AnomalyDto.fromDomain(a));
    return dto;
  }
}
