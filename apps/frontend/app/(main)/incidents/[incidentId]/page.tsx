"use client"

import * as React from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"
import { Incident, Project, Anomaly } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { 
  ArrowLeft, 
  CheckCircle, 
  Clock, 
  AlertTriangle, 
  Flame, 
  Loader2, 
  RotateCcw, 
  FileText, 
  Sparkles,
  Bot,
  Activity,
  UserCheck
} from "lucide-react"
import ReactMarkdown from "react-markdown"

export default function IncidentDetailPage() {
  const params = useParams()
  const router = useRouter()
  const incidentId = params.incidentId as string

  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  const [incident, setIncident] = React.useState<Incident | null>(null)
  const [anomalies, setAnomalies] = React.useState<Anomaly[]>([])
  
  const [isLoading, setIsLoading] = React.useState(true)
  const [isActionLoading, setIsActionLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null)

  // AI explanation state for correlated anomalies
  const [expandedAnomaly, setExpandedAnomaly] = React.useState<string | null>(null)
  const [explanations, setExplanations] = React.useState<Record<string, string>>({})
  const [explaining, setExplaining] = React.useState<Record<string, boolean>>({})

  // Fetch projects first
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
          }
        }
      } catch (err) {
        console.error("Failed to load projects", err)
      }
    }
    fetchProjects()
    return () => { isMounted = false }
  }, [activeOrg, accessToken])

  // Fetch incident and associated anomalies
  const loadIncidentData = React.useCallback(async () => {
    if (!activeOrg || !accessToken || !selectedProjectId || !incidentId) return
    setIsLoading(true)
    setError(null)

    try {
      const data = await api.incidents.get(activeOrg.id, selectedProjectId, incidentId)
      setIncident(data)

      // Fetch anomalies around the incident start time (1 hour window)
      try {
        const fromDate = new Date(new Date(data.startedAt).getTime() - 30 * 60 * 1000).toISOString()
        const toDate = new Date(new Date(data.lastSeenAt).getTime() + 30 * 60 * 1000).toISOString()
        const anomalyRes = await api.anomalies.list(activeOrg.id, selectedProjectId, {
          from: fromDate,
          to: toDate,
          limit: 10,
        })
        const items = anomalyRes.anomalies || anomalyRes.items || []
        setAnomalies(items)
      } catch (err) {
        console.warn("Could not load correlated anomalies:", err)
      }
    } catch (err) {
      if (err instanceof Error) setError(err.message)
      else setError("Failed to load incident")
    } finally {
      setIsLoading(false)
    }
  }, [activeOrg, accessToken, selectedProjectId, incidentId])

  React.useEffect(() => {
    if (selectedProjectId) {
      loadIncidentData()
    }
  }, [selectedProjectId, loadIncidentData])

  // Incident Actions
  const handleAcknowledge = async () => {
    if (!activeOrg || !selectedProjectId || !incidentId) return
    setIsActionLoading(true)
    try {
      const updated = await api.incidents.acknowledge(activeOrg.id, selectedProjectId, incidentId)
      setIncident(updated)
      setActionSuccess("Incident acknowledged.")
      setTimeout(() => setActionSuccess(null), 3000)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsActionLoading(false)
    }
  }

  const handleResolve = async () => {
    if (!activeOrg || !selectedProjectId || !incidentId) return
    setIsActionLoading(true)
    try {
      const updated = await api.incidents.resolve(activeOrg.id, selectedProjectId, incidentId)
      setIncident(updated)
      setActionSuccess("Incident resolved.")
      setTimeout(() => setActionSuccess(null), 3000)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsActionLoading(false)
    }
  }

  const handleReopen = async () => {
    if (!activeOrg || !selectedProjectId || !incidentId) return
    setIsActionLoading(true)
    try {
      const updated = await api.incidents.reopen(activeOrg.id, selectedProjectId, incidentId)
      setIncident(updated)
      setActionSuccess("Incident reopened.")
      setTimeout(() => setActionSuccess(null), 3000)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsActionLoading(false)
    }
  }

  const handleExplain = async (anomalyId: string) => {
    if (!activeOrg || !selectedProjectId) return
    if (explanations[anomalyId] || explaining[anomalyId]) return

    setExplaining(prev => ({ ...prev, [anomalyId]: true }))
    try {
      const res = await api.anomalies.getExplanation(activeOrg.id, selectedProjectId, anomalyId)
      setExplanations(prev => ({ ...prev, [anomalyId]: res.explanation }))
    } catch (err) {
      console.error("AI explanation error:", err)
    } finally {
      setExplaining(prev => ({ ...prev, [anomalyId]: false }))
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !incident) {
    return (
      <div className="space-y-6 animate-in fade-in max-w-4xl">
        <Button variant="ghost" onClick={() => router.push("/incidents")} className="font-bold uppercase">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Incidents
        </Button>
        <div className="p-6 bg-danger/10 border-2 border-danger text-danger font-bold uppercase">
          {error || "Incident not found in the selected project"}
        </div>
        {projects.length > 1 && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono uppercase text-muted-foreground">Switch Project:</span>
            <select
              className="h-9 border-2 border-border bg-background px-3 font-mono text-xs uppercase"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>
    )
  }

  const isResolved = incident.status === "RESOLVED"
  const isAcknowledged = incident.status === "ACKNOWLEDGED"
  const isOpen = incident.status === "OPEN"

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-6xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between border-b-2 border-border pb-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push("/incidents")} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-bold text-muted-foreground">#{incident.id.slice(0, 8)}</span>
              <h1 className="text-2xl font-bold uppercase tracking-tight">{incident.title}</h1>
              <Badge variant={incident.severity === 'CRITICAL' ? 'danger' : incident.severity === 'HIGH' ? 'warning' : 'secondary'}>
                {incident.severity}
              </Badge>
              <Badge variant={isResolved ? 'success' : isOpen ? 'danger' : 'info'}>
                {incident.status}
              </Badge>
            </div>
            <p className="text-xs font-mono text-muted-foreground mt-1">
              Metric: <strong className="text-foreground uppercase">{incident.metric}</strong> • Direction: <strong className="text-foreground uppercase">{incident.direction}</strong>
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 w-full sm:w-auto">
          {isOpen && (
            <Button 
              variant="outline" 
              onClick={handleAcknowledge} 
              disabled={isActionLoading}
              className="font-bold uppercase shadow-neo-sm"
            >
              <UserCheck className="h-4 w-4 mr-2" />
              Acknowledge
            </Button>
          )}

          {!isResolved && (
            <Button 
              onClick={handleResolve} 
              disabled={isActionLoading}
              className="font-bold uppercase shadow-neo-sm bg-success text-white hover:bg-success/90 border-2 border-foreground"
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              Resolve Incident
            </Button>
          )}

          {isResolved && (
            <Button 
              variant="outline" 
              onClick={handleReopen} 
              disabled={isActionLoading}
              className="font-bold uppercase shadow-neo-sm"
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Reopen
            </Button>
          )}
        </div>
      </div>

      {actionSuccess && (
        <div className="p-3 bg-success/10 border-2 border-success text-success font-bold uppercase text-xs">
          {actionSuccess}
        </div>
      )}

      {/* KPI & Status Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-mono uppercase text-muted-foreground">Started At</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-sm font-bold">
              {new Date(incident.startedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-mono uppercase text-muted-foreground">Last Seen</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-sm font-bold">
              {new Date(incident.lastSeenAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-mono uppercase text-muted-foreground">Anomalies Detected</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-2xl font-bold text-foreground">
              {incident.anomalyCount}
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-border shadow-neo-sm">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-mono uppercase text-muted-foreground">Resolution State</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-sm font-bold">
              {incident.resolvedAt 
                ? `Resolved on ${new Date(incident.resolvedAt).toLocaleTimeString()}`
                : incident.acknowledgedAt 
                ? `Ack on ${new Date(incident.acknowledgedAt).toLocaleTimeString()}`
                : "Awaiting triage"}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Incident Description & Investigation Actions */}
      <div className="bg-surface border-2 border-border p-6 shadow-neo space-y-4">
        <h3 className="text-lg font-bold uppercase tracking-tight flex items-center gap-2">
          <Flame className="h-5 w-5 text-accent" /> Incident Overview
        </h3>
        <p className="text-sm font-mono text-foreground leading-relaxed">
          {incident.description || "Automated anomaly cluster triggered by intelligence engine z-score deviation threshold."}
        </p>

        <div className="pt-2 flex flex-wrap gap-4 items-center">
          <Link 
            href={`/logs?from=${encodeURIComponent(new Date(new Date(incident.startedAt).getTime() - 15 * 60 * 1000).toISOString())}&to=${encodeURIComponent(new Date(new Date(incident.lastSeenAt).getTime() + 15 * 60 * 1000).toISOString())}`}
          >
            <Button variant="outline" className="font-bold uppercase text-xs">
              <FileText className="h-4 w-4 mr-2" />
              View Correlated Logs
            </Button>
          </Link>

          <Link href="/anomalies">
            <Button variant="outline" className="font-bold uppercase text-xs">
              <Sparkles className="h-4 w-4 mr-2" />
              All Anomaly Signals
            </Button>
          </Link>
        </div>
      </div>

      {/* Correlated Anomalies & AI Root Cause Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold uppercase tracking-tight flex items-center gap-2">
            <Activity className="h-5 w-5 text-info" /> Correlated Anomaly Signals ({anomalies.length})
          </h2>
          <span className="text-xs font-mono text-muted-foreground">Evaluated by moving Z-score detector</span>
        </div>

        {anomalies.length === 0 ? (
          <div className="p-8 text-center bg-surface border-2 border-border shadow-neo-sm font-mono text-sm text-muted-foreground">
            No isolated single-metric anomalies within this window.
          </div>
        ) : (
          <div className="space-y-3">
            {anomalies.map((anomaly) => {
              const isExpanded = expandedAnomaly === anomaly.anomalyId
              return (
                <div key={anomaly.anomalyId} className="border-2 border-border bg-background shadow-neo-sm">
                  <div 
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-muted/30 transition-colors"
                    onClick={() => setExpandedAnomaly(isExpanded ? null : anomaly.anomalyId)}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <Badge variant={anomaly.severity === 'CRITICAL' ? 'danger' : 'warning'}>
                          {anomaly.severity}
                        </Badge>
                        <span className="font-mono text-sm font-bold uppercase">{anomaly.metric}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {Math.abs(anomaly.zScore).toFixed(1)}σ deviation
                        </span>
                      </div>
                      <p className="text-xs font-mono text-muted-foreground">{anomaly.reason}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono text-muted-foreground">
                        {new Date(anomaly.timestamp).toLocaleTimeString()}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 font-bold text-[10px] uppercase gap-1"
                        onClick={(e) => {
                          e.stopPropagation()
                          setExpandedAnomaly(anomaly.anomalyId)
                          handleExplain(anomaly.anomalyId)
                        }}
                      >
                        {explaining[anomaly.anomalyId] ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Bot className="h-3.5 w-3.5 text-info" />
                        )}
                        AI Analysis
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-6 border-t-2 border-border bg-surface space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono border-b border-border pb-4">
                        <div><span className="text-muted-foreground">Observed:</span> <strong>{anomaly.value.toFixed(2)}</strong></div>
                        <div><span className="text-muted-foreground">Baseline Mean:</span> <strong>{anomaly.baselineMean.toFixed(2)}</strong></div>
                        <div><span className="text-muted-foreground">Baseline StdDev:</span> <strong>{anomaly.baselineStdDev.toFixed(2)}</strong></div>
                        <div><span className="text-muted-foreground">Z-Score:</span> <strong>{anomaly.zScore.toFixed(2)}</strong></div>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-xs font-bold uppercase flex items-center gap-1.5 text-muted-foreground">
                          <Bot className="h-4 w-4 text-info" /> Root Cause Diagnosis
                        </h4>

                        {explaining[anomaly.anomalyId] && (
                          <div className="flex items-center gap-2 py-4 text-xs font-mono text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Synthesizing AI explanation...
                          </div>
                        )}

                        {explanations[anomaly.anomalyId] && !explaining[anomaly.anomalyId] && (
                          <div className="prose prose-sm prose-invert max-w-none text-foreground font-sans bg-muted/40 p-4 border border-border">
                            <ReactMarkdown>{explanations[anomaly.anomalyId]}</ReactMarkdown>
                          </div>
                        )}

                        {!explanations[anomaly.anomalyId] && !explaining[anomaly.anomalyId] && (
                          <p className="text-xs font-mono text-muted-foreground">
                            Click "AI Analysis" to query the AI inference engine for root cause insights.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
