"use client"

import * as React from "react"
import { Badge } from "@/components/ui/badge"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Activity, Server, Database, CheckCircle, XCircle } from "lucide-react"

interface ServiceInfo {
  serviceName: string;
  environment: string;
  uptimeSeconds: number;
}

interface LivenessInfo {
  status: string;
}

interface ReadinessInfo {
  status: string;
  info?: Record<string, { status: string }>;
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
        fetch(`${baseUrl}/health/ready`)
      ])

      if (!infoRes.ok || !liveRes.ok || !readyRes.ok) {
        throw new Error("Failed to fetch system health data")
      }

      const info = await infoRes.json()
      const live = await liveRes.json()
      const ready = await readyRes.json()

      setServiceInfo(info.data || info)
      setLiveness(live.data || live)
      setReadiness(ready.data || ready)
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
    // We delay the first fetch slightly to avoid the synchronous setState warning
    const timeout = setTimeout(() => {
      fetchHealth()
    }, 0)
    const interval = setInterval(fetchHealth, 10000)
    return () => {
      clearTimeout(timeout)
      clearInterval(interval)
    }
  }, [fetchHealth])

  if (loading && !serviceInfo) {
    return <div className="p-4 border border-border bg-surface shadow-md animate-pulse">Loading system health...</div>
  }

  if (error) {
    return (
      <div className="p-4 border border-danger bg-danger/10 text-danger-foreground shadow-md">
        <h3 className="font-bold uppercase flex items-center gap-2"><XCircle className="w-5 h-5" /> Error fetching health</h3>
        <p className="font-mono mt-2">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold uppercase tracking-tight">System Health</h2>
          <p className="text-sm text-muted-foreground font-mono">Real-time health status of backend services</p>
        </div>
        <button onClick={() => { setLoading(true); fetchHealth(); }} className="px-4 py-2 border border-foreground bg-surface font-bold uppercase text-sm shadow-md hover:translate-y-[2px] hover:shadow-sm transition-all">
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border border-border rounded-none shadow-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-muted-foreground">
              <Server className="w-4 h-4" /> Service Info
            </CardTitle>
          </CardHeader>
          <CardContent>
            {serviceInfo ? (
              <div className="space-y-2 font-mono text-sm">
                <div className="flex justify-between border-b border-border pb-1">
                  <span className="text-muted-foreground">Name:</span>
                  <span className="font-bold">{serviceInfo.serviceName}</span>
                </div>
                <div className="flex justify-between border-b border-border pb-1">
                  <span className="text-muted-foreground">Environment:</span>
                  <span className="font-bold">{serviceInfo.environment}</span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-muted-foreground">Uptime:</span>
                  <span className="font-bold">{serviceInfo.uptimeSeconds}s</span>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm font-mono">No data</p>
            )}
          </CardContent>
        </Card>

        <Card className="border border-border rounded-none shadow-md">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-muted-foreground">
              <Activity className="w-4 h-4" /> Liveness
            </CardTitle>
          </CardHeader>
          <CardContent>
            {liveness ? (
              <div className="flex items-center gap-3">
                {liveness.status === 'ok' ? (
                  <CheckCircle className="w-8 h-8 text-success" />
                ) : (
                  <XCircle className="w-8 h-8 text-danger" />
                )}
                <div>
                  <div className="font-bold uppercase text-lg">{liveness.status}</div>
                  <div className="text-xs text-muted-foreground font-mono">Process is responding</div>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm font-mono">No data</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border border-border rounded-none shadow-md">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-muted-foreground">
            <Database className="w-4 h-4" /> Dependencies Readiness
          </CardTitle>
        </CardHeader>
        <CardContent>
          {readiness && readiness.info ? (
            <div className="space-y-3">
              {Object.entries(readiness.info).map(([key, value]) => (
                <div key={key} className="flex justify-between items-center border-b border-border pb-2 last:border-0 last:pb-0">
                  <span className="font-mono text-sm capitalize">{key.replace('_', ' ')}</span>
                  <Badge variant={value.status === 'up' ? 'success' : 'danger'} className="uppercase">
                    {value.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm font-mono">No data</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
