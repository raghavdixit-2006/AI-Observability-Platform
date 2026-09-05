export type IncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type IncidentSeverity = 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type IncidentMetric = 'log_volume' | 'error_rate';
export type IncidentDirection = 'spike' | 'drop';

export interface Incident {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  description: string | null;
  status: IncidentStatus;
  severity: IncidentSeverity;
  metric: IncidentMetric;
  direction: IncidentDirection;
  startedAt: Date;
  lastSeenAt: Date;
  anomalyCount: number;
  resolvedAt: Date | null;
  acknowledgedAt: Date | null;
  acknowledgedBy: string | null;
  resolvedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateIncidentData {
  organizationId: string;
  projectId: string;
  title: string;
  description?: string | null;
  status?: IncidentStatus;
  severity: IncidentSeverity;
  metric: IncidentMetric;
  direction: IncidentDirection;
  startedAt: Date;
  lastSeenAt: Date;
  anomalyCount?: number;
}

export interface UpdateIncidentData {
  title?: string;
  description?: string | null;
  status?: IncidentStatus;
  severity?: IncidentSeverity;
  lastSeenAt?: Date;
  anomalyCount?: number;
  resolvedAt?: Date | null;
  acknowledgedAt?: Date | null;
  acknowledgedBy?: string | null;
  resolvedBy?: string | null;
}
