import type {
  DashboardSummary,
  Incident,
  IncidentStatus,
  ChartDataPoint,
  LogEntry,
  Severity,
  Alert,
  MonitoredService
} from "@/types"

// Simulate network latency
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export async function getDashboardSummary(): Promise<DashboardSummary> {
  await delay(800)
  return {
    logsPerMinute: 12482,
    logsTrend: 12,
    errors: 324,
    errorsTrend: -4,
    activeIncidents: 3,
    errorRate: 2.6,
    errorRateTrend: 0.2
  }
}

export async function getRecentIncidents(): Promise<Incident[]> {
  await delay(1000)
  return [
    {
      id: "184",
      title: "Database Latency Spike",
      description: "Postgres primary connection pool saturation causing cascade latency",
      severity: "CRITICAL",
      status: "OPEN",
      metric: "log_volume",
      direction: "spike",
      startedAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      lastSeenAt: new Date().toISOString(),
      anomalyCount: 14,
      resolvedAt: null,
      acknowledgedAt: null,
      createdAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      updatedAt: new Date().toISOString(),
      affectedServices: ["postgres", "payment-service"],
    },
    {
      id: "183",
      title: "Authentication Failure Spike",
      description: "Elevated 401 and 500 responses from auth service",
      severity: "HIGH",
      status: "ACKNOWLEDGED",
      metric: "error_rate",
      direction: "spike",
      startedAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
      lastSeenAt: new Date().toISOString(),
      anomalyCount: 8,
      resolvedAt: null,
      acknowledgedAt: new Date().toISOString(),
      createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
      updatedAt: new Date().toISOString(),
      affectedServices: ["auth-service"],
    },
    {
      id: "182",
      title: "Kafka Consumer Lag",
      description: "Telemetry worker falling behind ingestion partition queue",
      severity: "MEDIUM",
      status: "RESOLVED",
      metric: "log_volume",
      direction: "drop",
      startedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
      lastSeenAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      anomalyCount: 3,
      resolvedAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
      acknowledgedAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
      createdAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
      updatedAt: new Date().toISOString(),
      affectedServices: ["kafka-consumer", "notification-service"],
    }
  ]
}

export async function getChartData(): Promise<ChartDataPoint[]> {
  await delay(900)
  const data: ChartDataPoint[] = []
  const now = new Date()
  for (let i = 24; i >= 0; i--) {
    const time = new Date(now.getTime() - i * 60 * 60 * 1000)
    data.push({
      time: `${time.getHours()}:00`,
      volume: Math.floor(Math.random() * 5000) + 8000,
      errors: Math.floor(Math.random() * 200) + 50
    })
  }
  return data
}

export interface LogFilter {
  query: string
  services: string[]
  severities: Severity[]
  timeRange: string
}

export async function getLogs(page: number, filters?: LogFilter): Promise<{ data: LogEntry[], total: number }> {
  await delay(600)
  
  const mockServices = ["auth-service", "payment-service", "postgres", "kafka-consumer", "notification-service"]
  const mockMessages = ["User authenticated", "Payment processed successfully", "Connection timeout", "Failed to commit offset", "Email sent"]
  
  let logs: LogEntry[] = Array.from({ length: 150 }).map((_, i) => {
    const sevValue = Math.random()
    const severity: Severity = sevValue > 0.95 ? "CRITICAL" : sevValue > 0.85 ? "HIGH" : sevValue > 0.6 ? "MEDIUM" : "LOW"
    const service = mockServices[Math.floor(Math.random() * mockServices.length)]
    
    const methods = ["GET", "POST", "PUT", "DELETE"]
    const paths = ["/api/payments", "/api/auth/login", "/api/users", "/healthz", "/api/checkout"]
    const statuses = [200, 201, 400, 401, 403, 404, 500, 503]
    
    let status = 200
    if (severity === "CRITICAL" || severity === "HIGH") status = 500
    else if (severity === "MEDIUM") status = statuses[Math.floor(Math.random() * 3) + 2]
    else status = statuses[Math.floor(Math.random() * 2)]
    
    const level = severity === "CRITICAL" ? "fatal" : severity === "HIGH" ? "error" : severity === "MEDIUM" ? "warn" : "info"

    return {
      id: `log-${Date.now()}-${i}`,
      timestamp: new Date(Date.now() - Math.floor(Math.random() * 1000 * 60 * 60 * 24)).toISOString(),
      level,
      severity,
      service,
      status,
      method: methods[Math.floor(Math.random() * methods.length)],
      path: paths[Math.floor(Math.random() * paths.length)],
      message: severity === "CRITICAL" ? "System crashed unexpectedly" : mockMessages[Math.floor(Math.random() * mockMessages.length)],
      payload: {
        environment: "production",
        region: "us-east-1",
        requestId: `req-${Math.floor(Math.random() * 100000)}`,
        metadata: {
          cpu_usage: `${Math.floor(Math.random() * 100)}%`,
          memory_usage: `${Math.floor(Math.random() * 1024)}MB`
        }
      }
    }
  })

  logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  if (filters) {
    if (filters.query) {
      logs = logs.filter(log => log.message.toLowerCase().includes(filters.query.toLowerCase()) || log.service.toLowerCase().includes(filters.query.toLowerCase()))
    }
    if (filters.services.length > 0) {
      logs = logs.filter(log => filters.services.includes(log.service))
    }
    if (filters.severities.length > 0) {
      logs = logs.filter(log => log.severity && filters.severities.includes(log.severity))
    }
  }

  const pageSize = 20
  const start = (page - 1) * pageSize
  const paginatedLogs = logs.slice(start, start + pageSize)

  return {
    data: paginatedLogs,
    total: logs.length
  }
}

export async function getAlerts(): Promise<Alert[]> {
  await delay(700)
  return [
    {
      id: "a-1",
      name: "High Error Rate Spike",
      condition: "Error Rate > 5% for 2 consecutive evaluation windows",
      status: "FIRING",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
      service: "payment-service",
      severity: "CRITICAL"
    },
    {
      id: "a-2",
      name: "Log Volume Drop Anomaly",
      condition: "Z-score deviation < -2.5 from 24h baseline",
      status: "FIRING",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      service: "telemetry-worker",
      severity: "HIGH"
    },
    {
      id: "a-3",
      name: "Log Volume Spike",
      condition: "Z-score deviation > 3.0 from moving baseline",
      status: "OK",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
      service: "auth-service",
      severity: "MEDIUM"
    },
    {
      id: "a-4",
      name: "Kafka Lag Threshold",
      condition: "Consumer lag > 1000 records",
      status: "MUTED",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
      service: "kafka-consumer",
      severity: "MEDIUM"
    },
    {
      id: "a-5",
      name: "Unhandled Exception Spike",
      condition: "Fatal/Error logs > 10 in 1 minute",
      status: "OK",
      lastTriggered: null,
      service: "api-gateway",
      severity: "HIGH"
    }
  ]
}

export async function getAllIncidents(statusFilter?: string): Promise<Incident[]> {
  await delay(800)
  
  const mockTitles = [
    "Database Latency Spike", "Authentication Failure Spike", "Kafka Consumer Lag", 
    "API Gateway 5xx Errors", "Cache Cluster Evictions", "Redis Memory Limit Reached",
    "Missing Metrics in Prometheus", "High CPU in Payment Worker", "OOM Killed Postgres Pod"
  ]

  let incidents: Incident[] = Array.from({ length: 35 }).map((_, i) => {
    const r = Math.random()
    const severity = r > 0.9 ? "CRITICAL" : r > 0.7 ? "HIGH" : "MEDIUM"
    
    const isRecent = i < 5
    let status: IncidentStatus = "RESOLVED"
    if (isRecent) {
      const s = Math.random()
      status = s > 0.5 ? "OPEN" : "ACKNOWLEDGED"
    }

    const titleIndex = Math.floor(Math.random() * mockTitles.length)
    const startedAt = new Date(Date.now() - Math.floor(Math.random() * 1000 * 60 * 60 * 24 * 14)).toISOString()
    
    return {
      id: `inc-${Date.now() - i * 10000}-${i}`,
      title: mockTitles[titleIndex],
      description: "Automated incident generated from ML anomaly detection.",
      severity,
      status,
      metric: i % 2 === 0 ? "error_rate" : "log_volume",
      direction: i % 3 === 0 ? "drop" : "spike",
      startedAt,
      lastSeenAt: new Date().toISOString(),
      anomalyCount: Math.floor(Math.random() * 12) + 1,
      resolvedAt: status === "RESOLVED" ? new Date().toISOString() : null,
      acknowledgedAt: status === "ACKNOWLEDGED" ? new Date().toISOString() : null,
      createdAt: startedAt,
      updatedAt: new Date().toISOString(),
    }
  })

  incidents.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  if (statusFilter && statusFilter !== 'ALL') {
    if (statusFilter === 'OPEN_ACTIVE') {
      incidents = incidents.filter(i => i.status !== 'RESOLVED')
    } else {
      incidents = incidents.filter(i => i.status === statusFilter)
    }
  }

  return incidents
}

export async function getServices(): Promise<MonitoredService[]> {
  await delay(600)
  return [
    {
      id: "srv-1",
      name: "auth-service",
      description: "Handles user authentication and JWT issuing.",
      health: "HEALTHY",
      errorRate: 0.01,
      uptime: 99.99
    },
    {
      id: "srv-2",
      name: "payment-service",
      description: "Processes Stripe integrations.",
      health: "DEGRADED",
      errorRate: 2.4,
      uptime: 99.1
    },
    {
      id: "srv-3",
      name: "postgres-primary",
      description: "Core transactional database.",
      health: "HEALTHY",
      errorRate: 0.00,
      uptime: 100
    },
    {
      id: "srv-4",
      name: "redis-cache",
      description: "Session and ephemeral data cache.",
      health: "DOWN",
      errorRate: 100,
      uptime: 98.4
    },
    {
      id: "srv-5",
      name: "notification-worker",
      description: "Async email and SMS dispatcher.",
      health: "HEALTHY",
      errorRate: 0.5,
      uptime: 99.5
    },
    {
      id: "srv-6",
      name: "api-gateway",
      description: "Main ingress router for microservices.",
      health: "HEALTHY",
      errorRate: 0.12,
      uptime: 99.95
    }
  ]
}
