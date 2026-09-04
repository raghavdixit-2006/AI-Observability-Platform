export type AnomalyMetric = 'log_volume' | 'error_rate';
export type AnomalyDirection = 'spike' | 'drop';
export type AnomalySeverity = 'medium' | 'high' | 'critical';

export interface Anomaly {
  anomalyId: string;
  timestamp: Date;
  metric: AnomalyMetric;
  value: number;
  baselineMean: number;
  baselineStdDev: number;
  zScore: number;
  direction: AnomalyDirection;
  severity: AnomalySeverity;
  reason: string;
}
