"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Activity, Server, Database, CheckCircle, XCircle, RefreshCw, Cpu } from "lucide-react"
import { Button } from "@/components/ui/button"

interface ServiceInfo {
  serviceName: string
  environment: string
  uptimeSeconds: number
}

interface LivenessInfo {
  status: string
}

interface ReadinessInfo {
  status: string
  details?: Record<string, { status: string; [key: string]: unknown }>
  info?: Record<string, { status: string; [key: string]: unknown }>
}

export function SystemHealth() {
  const [serviceInfo, setServiceInfo] = React.useState<ServiceInfo | null>(null)
  const [liveness, setLiveness] = React.useState<LivenessInfo | null>(null)
  const [readiness, setReadiness] = React.useState<ReadinessInfo | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)

  const fetchHealth = React.useCallback(async () => {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      
      const [infoRes, liveRes, readyRes] = await Promise.all([
        fetch(`${baseUrl}/`),
        fetch(`${baseUrl}/health/live`),
        fetch(`${baseUrl}/health/ready`),
      ])

      const infoRaw = await infoRes.json().catch(() => ({}))
      const liveRaw = await liveRes.json().catch(() => ({}))
      const readyRaw = await readyRes.json().catch(() => ({}))

      setServiceInfo(infoRaw.data || infoRaw)
      setLiveness(liveRaw.data || liveRaw)
      setReadiness(readyRaw.data || readyRaw)
      setError(null)
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError("An unknown error occurred")
      }
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    const timeout = setTimeout(() => {
      fetchHealth()
    }, 0)
    const interval = setInterval(fetchHealth, 10000)
    return () => {
      clearTimeout(timeout)
      clearInterval(interval)
    }
  }, [fetchHealth])

  const dependencies = readiness?.details || readiness?.info || {}

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center border-b-2 border-border pb-2">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-tight">System Infrastructure Health</h2>
          <p className="text-sm text-muted-foreground font-mono mt-1">Real-time status of NestJS, PostgreSQL, Redis, and Kafka cluster</p>
        </div>
        <Button 
          onClick={() => { setLoading(true); fetchHealth(); }} 
          variant="outline" 
          className="font-bold uppercase text-xs shadow-neo-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="p-4 border-2 border-danger bg-danger/10 text-danger shadow-neo-sm">
          <h3 className="font-bold uppercase flex items-center gap-2"><XCircle className="w-5 h-5" /> Error fetching health</h3>
          <p className="font-mono text-xs mt-2">{error}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-mono uppercase flex items-center gap-2 text-muted-foreground">
              <Server className="w-4 h-4" /> Core API Process
            </CardTitle>
          </CardHeader>
          <CardContent>
            {serviceInfo ? (
              <div className="space-y-2 font-mono text-xs">
                <div className="flex justify-between border-b border-border pb-1.5">
                  <span className="text-muted-foreground">Service Name:</span>
                  <span className="font-bold">{serviceInfo.serviceName || "AI Observability Backend"}</span>
                </div>
                <div className="flex justify-between border-b border-border pb-1.5">
                  <span className="text-muted-foreground">Environment:</span>
                  <span className="font-bold uppercase">{serviceInfo.environment || "development"}</span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-muted-foreground">Process Uptime:</span>
                  <span className="font-bold">{serviceInfo.uptimeSeconds || 0}s</span>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground text-xs font-mono">No service data available</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-mono uppercase flex items-center gap-2 text-muted-foreground">
              <Activity className="w-4 h-4" /> Liveness Probe
            </CardTitle>
          </CardHeader>
          <CardContent>
            {liveness ? (
              <div className="flex items-center gap-3">
                {liveness.status === 'ok' ? (
                  <CheckCircle className="w-7 h-7 text-success" />
                ) : (
                  <XCircle className="w-7 h-7 text-danger" />
                )}
                <div>
                  <div className="font-bold uppercase text-base">{liveness.status}</div>
                  <div className="text-xs text-muted-foreground font-mono">HTTP loop responsive at /api/v1/health/live</div>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground text-xs font-mono">Awaiting probe...</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-2 border-border shadow-neo-sm">
        <CardHeader className="pb-2 border-b border-border">
          <CardTitle className="text-xs font-mono uppercase flex items-center justify-between text-muted-foreground">
            <span className="flex items-center gap-2">
              <Database className="w-4 h-4" /> Readiness & Infrastructure Dependencies
            </span>
            {readiness && (
              <Badge variant={readiness.status === 'ok' ? 'success' : 'danger'}>
                STATUS: {readiness.status}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {Object.keys(dependencies).length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Object.entries(dependencies).map(([key, value]) => {
                const isUp = value.status === 'up'
                return (
                  <div key={key} className="flex justify-between items-center border-2 border-border p-3 bg-surface">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-muted-foreground" />
                      <span className="font-mono text-xs font-bold uppercase">{key.replace('_', ' ')}</span>
                    </div>
                    <Badge variant={isUp ? 'success' : 'danger'} className="uppercase">
                      {value.status}
                    </Badge>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-muted-foreground text-xs font-mono">No infrastructure status reported yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
