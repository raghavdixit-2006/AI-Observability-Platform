export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "FATAL" | "ERROR" | "WARN" | "INFO" | "DEBUG"
export type IncidentStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED"
export type IncidentSeverity = "MEDIUM" | "HIGH" | "CRITICAL"
export type IncidentMetric = "log_volume" | "error_rate" | string
export type IncidentDirection = "spike" | "drop" | "UP" | "DOWN" | string

export interface Incident {
  id: string
  organizationId?: string
  projectId?: string
  title: string
  description: string | null
  status: IncidentStatus | string
  severity: IncidentSeverity | string
  metric: IncidentMetric
  direction: IncidentDirection
  startedAt: string
  lastSeenAt: string
  anomalyCount: number
  resolvedAt: string | null
  acknowledgedAt: string | null
  acknowledgedBy?: string | null
  resolvedBy?: string | null
  createdAt: string
  updatedAt: string
  affectedServices?: string[]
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
  direction: "UP" | "DOWN" | string
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | string
  reason: string
}

export interface AnomalyExplanationResponse {
  anomaly: Anomaly
  explanation: string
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
  status?: number
  severity?: Severity
  method?: string
  path?: string
  payload?: Record<string, unknown>
}


export type AlertStatus = "TRIGGERED" | "RESOLVED" | "SUPPRESSED"

export interface Alert {
  id: string
  name: string
  condition: string
  status: AlertStatus
  lastTriggered: string | null
  service: string
  severity?: Severity
}

export type ServiceHealth = "HEALTHY" | "DEGRADED" | "DOWN"

export interface MonitoredService {
  id: string
  name: string
  description: string
  health: ServiceHealth
  errorRate: number
  uptime?: number
}

export type ProjectStatus = "active" | "archived"

export interface Project {
  id: string
  organizationId: string
  name: string
  slug: string
  description: string | null
  status: ProjectStatus
  createdBy?: string | null
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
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
  createdBy?: string
  rawKey?: string
}

export interface Organization {
  id: string
  name: string
  slug: string
  role?: string
  createdAt: string
  updatedAt?: string
}

export interface OrganizationMember {
  id: string
  userId: string
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER"
  createdAt: string
}

export interface UserProfile {
  id: string
  email: string
  displayName: string
  emailVerifiedAt?: string
  createdAt: string
  tokenVersion?: number
}

export interface ServiceInfo {
  serviceName: string
  environment: string
  uptimeSeconds: number
}

export interface HealthCheckResult {
  status: "ok" | "error" | "shutting_down" | string
  details?: Record<string, { status: "up" | "down" | string; [key: string]: unknown }>
  info?: Record<string, { status: "up" | "down" | string; [key: string]: unknown }>
  error?: Record<string, { status: "up" | "down" | string; [key: string]: unknown }>
}
