export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
export type IncidentStatus = "OPEN" | "ACKNOWLEDGED" | "INVESTIGATING" | "RESOLVED"

export interface Incident {
  id: string
  title: string
  severity: Severity
  status: IncidentStatus
  startedAt: string
  affectedServices: string[]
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

export interface LogEntry {
  id: string
  timestamp: string
  severity: Severity
  service: string
  message: string
  status?: number
  method?: string
  path?: string
  payload: Record<string, unknown>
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
  uptime: number
}
