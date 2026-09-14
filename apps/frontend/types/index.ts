export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
export type IncidentStatus = "OPEN" | "RESOLVED"

export interface Incident {
  id: string
  title: string
  description: string | null
  status: IncidentStatus | string
  severity: string
  metric: string
  direction: string
  startedAt: string
  lastSeenAt: string
  anomalyCount: number
  resolvedAt: string | null
  acknowledgedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AnalyticsLevels {
  debug: number
  info: number
  warn: number
  error: number
  fatal: number
}

export interface AnalyticsService {
  service: string
  count: number
  errorCount: number
}

export interface AnalyticsTimeline {
  timestamp: string
  count: number
  errorCount: number
}

export interface AnalyticsOverview {
  from: string
  to: string
  totalLogs: number
  levels: AnalyticsLevels
  errorRate: number
  services: AnalyticsService[]
  timeline: AnalyticsTimeline[]
}

export interface Anomaly {
  anomalyId: string
  timestamp: string
  metric: string
  value: number
  baselineMean: number
  baselineStdDev: number
  zScore: number
  direction: string
  severity: string
  reason: string
}

export interface DashboardSummary {
  logsPerMinute: number
  logsTrend: number
  errors: number
  errorsTrend: number
  activeIncidents: number
  errorRate: number
  errorRateTrend: number
}

export interface ChartDataPoint {
  time: string
  volume: number
  errors: number
}

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal"

export interface LogEntry {
  id: string
  timestamp: string
  level: LogLevel | string
  service: string
  message: string
  traceId?: string
  spanId?: string
  attributes?: Record<string, unknown>
}

export type AlertStatus = "FIRING" | "OK" | "MUTED"

export interface Alert {
  id: string
  name: string
  condition: string
  status: AlertStatus
  lastTriggered: string | null
  service: string
}

export type ServiceHealth = "HEALTHY" | "DEGRADED" | "DOWN"

export interface MonitoredService {
  id: string
  name: string
  description: string
  health: ServiceHealth
  errorRate: number
}

export type ProjectStatus = "active" | "archived"

export interface Project {
  id: string
  organizationId: string
  name: string
  slug: string
  description: string | null
  status: ProjectStatus
  createdAt: string
  updatedAt: string
}

export interface ApiKey {
  id: string
  prefix: string
  name: string
  projectId: string
  organizationId: string
  expiresAt: string | null
  createdAt: string
  lastUsedAt: string | null
  revokedAt?: string | null
  rawKey?: string
}
