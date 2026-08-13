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
    logsTrend: 12, // +12%
    errors: 324,
    errorsTrend: -4, // -4%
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
      severity: "CRITICAL",
      status: "OPEN",
      startedAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      affectedServices: ["postgres", "payment-service"],
    },
    {
      id: "183",
      title: "Authentication Failure Spike",
      severity: "HIGH",
      status: "INVESTIGATING",
      startedAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
      affectedServices: ["auth-service"],
    },
    {
      id: "182",
      title: "Kafka Consumer Lag",
      severity: "MEDIUM",
      status: "ACKNOWLEDGED",
      startedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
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
  
  // Generate mock logs
  let logs: LogEntry[] = Array.from({ length: 150 }).map((_, i) => {
    const sevValue = Math.random()
    const severity: Severity = sevValue > 0.95 ? "CRITICAL" : sevValue > 0.85 ? "HIGH" : sevValue > 0.6 ? "MEDIUM" : "LOW"
    const service = mockServices[Math.floor(Math.random() * mockServices.length)]
    
    const methods = ["GET", "POST", "PUT", "DELETE"]
    const paths = ["/api/payments", "/api/auth/login", "/api/users", "/healthz", "/api/checkout"]
    const statuses = [200, 201, 400, 401, 403, 404, 500, 503]
    
    // Correlate status to severity
    let status = 200
    if (severity === "CRITICAL" || severity === "HIGH") status = 500
    else if (severity === "MEDIUM") status = statuses[Math.floor(Math.random() * 3) + 2] // 400s
    else status = statuses[Math.floor(Math.random() * 2)] // 200s
    
    return {
      id: `log-${Date.now()}-${i}`,
      timestamp: new Date(Date.now() - Math.floor(Math.random() * 1000 * 60 * 60 * 24)).toISOString(),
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

  // Sort by newest
  logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  // Apply filters if provided
  if (filters) {
    if (filters.query) {
      logs = logs.filter(log => log.message.toLowerCase().includes(filters.query.toLowerCase()) || log.service.toLowerCase().includes(filters.query.toLowerCase()))
    }
    if (filters.services.length > 0) {
      logs = logs.filter(log => filters.services.includes(log.service))
    }
    if (filters.severities.length > 0) {
      logs = logs.filter(log => filters.severities.includes(log.severity))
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
      name: "High CPU Usage",
      condition: "CPU > 90% for 5m",
      status: "FIRING",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
      service: "payment-service"
    },
    {
      id: "a-2",
      name: "Database Connection Pool Exhausted",
      condition: "Connections > 95%",
      status: "FIRING",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
      service: "postgres"
    },
    {
      id: "a-3",
      name: "Authentication Latency",
      condition: "p99 > 500ms for 2m",
      status: "OK",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
      service: "auth-service"
    },
    {
      id: "a-4",
      name: "Kafka Consumer Lag",
      condition: "Lag > 1000 messages",
      status: "MUTED",
      lastTriggered: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
      service: "kafka-consumer"
    },
    {
      id: "a-5",
      name: "5xx Error Rate Spike",
      condition: "5xx > 1% over 5m",
      status: "OK",
      lastTriggered: null,
      service: "api-gateway"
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
  const mockServices = [
    ["postgres", "payment-service"], ["auth-service"], ["kafka-consumer"],
    ["api-gateway", "auth-service"], ["redis", "session-service"], ["redis"],
    ["prometheus"], ["payment-worker"], ["postgres"]
  ]

  let incidents: Incident[] = Array.from({ length: 35 }).map((_, i) => {
    const r = Math.random()
    const severity: Severity = r > 0.9 ? "CRITICAL" : r > 0.7 ? "HIGH" : r > 0.4 ? "MEDIUM" : "LOW"
    
    const isRecent = i < 5
    let status: IncidentStatus = "RESOLVED"
    if (isRecent) {
      const s = Math.random()
      status = s > 0.6 ? "OPEN" : s > 0.3 ? "INVESTIGATING" : "ACKNOWLEDGED"
    }

    const titleIndex = Math.floor(Math.random() * mockTitles.length)
    
    return {
      id: `inc-${Date.now() - i * 10000}-${i}`,
      title: mockTitles[titleIndex],
      severity,
      status,
      startedAt: new Date(Date.now() - Math.floor(Math.random() * 1000 * 60 * 60 * 24 * 14)).toISOString(),
      affectedServices: mockServices[titleIndex]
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
