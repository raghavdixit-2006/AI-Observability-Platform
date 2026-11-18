"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"
import { Project, Incident, Anomaly } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { 
  Bell, 
  ShieldCheck, 
  AlertTriangle, 
  Flame, 
  Activity, 
  Loader2, 
  CheckCircle2, 
  Clock, 
  Cpu, 
  ChevronRight 
} from "lucide-react"
import Link from "next/link"

interface AlertPolicy {
  id: string
  name: string
  condition: string
  metric: string
  threshold: string
  status: "ACTIVE" | "FIRING" | "STANDBY"
  lastTriggered?: string | null
}

const ENGINE_POLICIES: AlertPolicy[] = [
  {
    id: "pol-1",
    name: "Z-Score Log Volume Spike",
    condition: "Log volume deviation > 3.0σ above rolling baseline",
    metric: "log_volume",
    threshold: "Z > 3.0",
    status: "ACTIVE",
  },
  {
    id: "pol-2",
    name: "Z-Score Ingestion Drop / Blackhole",
    condition: "Log volume deviation < -2.5σ below rolling baseline",
    metric: "log_volume",
    threshold: "Z < -2.5",
    status: "ACTIVE",
  },
  {
    id: "pol-3",
    name: "Error Rate Elevated Spike",
    condition: "Ratio of error + fatal logs to total volume exceeds baseline by 2.5σ",
    metric: "error_rate",
    threshold: "Z > 2.5",
    status: "ACTIVE",
  },
  {
    id: "pol-4",
    name: "Critical Infrastructure Signal",
    condition: "Postgres pool exhaustion or Kafka consumer lag exceeding cluster ceiling",
    metric: "system_health",
    threshold: "status == down",
    status: "ACTIVE",
  },
]

export default function AlertsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  const [activeIncidents, setActiveIncidents] = React.useState<Incident[]>([])
  const [recentAnomalies, setRecentAnomalies] = React.useState<Anomaly[]>([])
  const [isLoading, setIsLoading] = React.useState(true)

  // Fetch projects on mount
  React.useEffect(() => {
    let isMounted = true
    const fetchProjects = async () => {
      if (!activeOrg || !accessToken) return
      try {
        const data = await api.projects.list(activeOrg.id)
        if (isMounted) {
          setProjects(data || [])
          if (data && data.length > 0) {
            setSelectedProjectId(prev => prev || data[0].id)
          } else {
            setIsLoading(false)
          }
        }
      } catch (err) {
        console.error("Failed to load projects", err)
      }
    }
    fetchProjects()
    return () => { isMounted = false }
  }, [activeOrg, accessToken])

  // Fetch project-specific active incidents & anomalies
  React.useEffect(() => {
    let isMounted = true
    const loadAlertState = async () => {
      if (!activeOrg || !accessToken || !selectedProjectId) return
      setIsLoading(true)
      try {
        const [incidentsRes, anomaliesRes] = await Promise.all([
          api.incidents.list(activeOrg.id, selectedProjectId, { status: "OPEN", limit: 10 }),
          api.anomalies.list(activeOrg.id, selectedProjectId, { limit: 10 }),
        ])

        if (isMounted) {
          setActiveIncidents(incidentsRes.items || [])
          setRecentAnomalies(anomaliesRes.anomalies || anomaliesRes.items || [])
        }
      } catch (err) {
        console.error("Failed to fetch alert state", err)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadAlertState()
    return () => { isMounted = false }
  }, [activeOrg, accessToken, selectedProjectId])

  if (!activeOrg) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <div className="text-center p-6 bg-surface border-2 border-border shadow-neo">
          <p className="font-bold uppercase text-muted-foreground">No Organization Selected</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-6xl">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Alert Engine & Policies</h1>
          <p className="text-muted-foreground font-mono">Real-time alert policies evaluated continuously by backend intelligence plane.</p>
        </div>
        <div className="w-full sm:w-64">
          <select 
            className="h-10 w-full border-2 border-border bg-background px-3 font-bold uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground shadow-neo-sm"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
          >
            <option value="" disabled>Select Project</option>
            {projects.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      </header>

      {/* Live Firing Alerts Banner */}
      {activeIncidents.length > 0 && (
        <div className="p-6 bg-danger/10 border-2 border-danger shadow-neo space-y-3">
          <div className="flex items-center gap-2 text-danger font-bold uppercase text-base">
            <Flame className="h-5 w-5 animate-pulse" />
            <span>Firing Alerts ({activeIncidents.length} Active Incident{activeIncidents.length > 1 ? "s" : ""})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeIncidents.map(inc => (
              <div key={inc.id} className="p-4 bg-background border-2 border-danger/40 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="danger">{inc.severity}</Badge>
                    <span className="font-mono text-sm font-bold truncate max-w-xs">{inc.title}</span>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground mt-1">
                    Metric: {inc.metric} • Triggered: {new Date(inc.startedAt).toLocaleTimeString()}
                  </p>
                </div>
                <Link href={`/incidents/${inc.id}`}>
                  <Button size="sm" variant="outline" className="font-bold uppercase text-[10px] gap-1">
                    Triage <ChevronRight className="h-3 w-3" />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Automated Policies Table */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold uppercase tracking-tight flex items-center gap-2">
            <Cpu className="h-5 w-5 text-accent" /> Active ML Detector Policies
          </h2>
          <span className="text-xs font-mono text-muted-foreground">Evaluated per telemetry batch</span>
        </div>

        <div className="overflow-x-auto bg-background border-2 border-border shadow-neo">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface text-muted-foreground uppercase font-bold border-b-2 border-border">
              <tr>
                <th className="px-6 py-4">Policy Name</th>
                <th className="px-6 py-4">Target Metric</th>
                <th className="px-6 py-4">Evaluation Condition</th>
                <th className="px-6 py-4">Trigger Threshold</th>
                <th className="px-6 py-4 text-right">Engine Status</th>
              </tr>
            </thead>
            <tbody className="font-mono text-xs">
              {ENGINE_POLICIES.map((policy, idx) => {
                const isFiring = activeIncidents.some(i => i.metric === policy.metric)
                return (
                  <tr key={policy.id} className={`border-b-2 border-border hover:bg-muted/40 transition-colors ${idx === ENGINE_POLICIES.length - 1 ? 'border-b-0' : ''}`}>
                    <td className="px-6 py-4 font-bold text-foreground text-sm flex items-center gap-2">
                      <Bell className="h-4 w-4 text-muted-foreground" />
                      {policy.name}
                    </td>
                    <td className="px-6 py-4 uppercase font-bold text-muted-foreground">
                      {policy.metric}
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {policy.condition}
                    </td>
                    <td className="px-6 py-4 font-bold text-foreground">
                      <code className="bg-muted px-2 py-1 text-xs border border-border">{policy.threshold}</code>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Badge variant={isFiring ? "danger" : "success"}>
                        {isFiring ? "FIRING" : "MONITORING"}
                      </Badge>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Anomaly Signals */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold uppercase tracking-tight flex items-center gap-2">
            <Activity className="h-5 w-5 text-info" /> Recent Anomaly Signals ({recentAnomalies.length})
          </h2>
          <Link href="/anomalies" className="text-xs font-bold uppercase text-accent hover:underline">
            View All Signals →
          </Link>
        </div>

        {isLoading ? (
          <div className="p-12 text-center bg-surface border-2 border-border shadow-neo">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
          </div>
        ) : recentAnomalies.length === 0 ? (
          <div className="p-8 text-center bg-surface border-2 border-border shadow-neo font-mono text-sm text-muted-foreground">
            No anomaly threshold breaches recorded recently. System operating within normal baseline.
          </div>
        ) : (
          <div className="bg-surface border-2 border-border shadow-neo overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-muted/50 border-b-2 border-border uppercase font-bold text-muted-foreground">
                <tr>
                  <th className="px-6 py-3">Timestamp</th>
                  <th className="px-6 py-3">Metric</th>
                  <th className="px-6 py-3">Severity</th>
                  <th className="px-6 py-3">Deviation (Z)</th>
                  <th className="px-6 py-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {recentAnomalies.map((a, i) => (
                  <tr key={a.anomalyId} className={`border-border hover:bg-muted/30 transition-colors ${i !== recentAnomalies.length - 1 ? 'border-b-2' : ''}`}>
                    <td className="px-6 py-3 text-muted-foreground">{new Date(a.timestamp).toLocaleTimeString()}</td>
                    <td className="px-6 py-3 font-bold uppercase">{a.metric}</td>
                    <td className="px-6 py-3">
                      <Badge variant={a.severity === 'CRITICAL' ? 'danger' : 'warning'}>
                        {a.severity}
                      </Badge>
                    </td>
                    <td className="px-6 py-3 font-bold">{Math.abs(a.zScore).toFixed(1)}σ {a.direction === 'UP' ? '↑' : '↓'}</td>
                    <td className="px-6 py-3 text-foreground truncate max-w-sm">{a.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
