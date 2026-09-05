import type {
  AnomalyDirection,
  AnomalyMetric,
  AnomalySeverity,
} from './anomaly.types';

export interface PersistedAnomaly {
  id: string;
  organizationId: string;
  projectId: string;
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
  createdAt: Date;
}

export interface CreateAnomalyData {
  organizationId: string;
  projectId: string;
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
