"use client"

import * as React from "react"
import { useParams, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import { useToast } from "@/contexts/toast-context"
import { Incident } from "@/types"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  ArrowLeft, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Activity, 
  Loader2,
  RefreshCcw,
  CheckCircle,
  AlertCircle
} from "lucide-react"

export default function IncidentDetailPage() {
  const params = useParams()
  const router = useRouter()
  const incidentId = params.incidentId as string

  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const { activeProject } = useProject()
  const { toast } = useToast()

  const [incident, setIncident] = React.useState<Incident | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [actionLoading, setActionLoading] = React.useState<string | null>(null)

  const fetchIncident = React.useCallback(async () => {
    if (!activeOrg || !accessToken || !activeProject?.id) return
    
    setIsLoading(true)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/incidents/${incidentId}`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error("Incident not found")
        }
        throw new Error("Failed to load incident")
      }
      
      const data = await res.json()
      setIncident(data.data || data)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [activeOrg, activeProject?.id, incidentId, accessToken])

  React.useEffect(() => {
    fetchIncident()
  }, [fetchIncident])

  const handleAction = async (action: 'acknowledge' | 'resolve' | 'reopen') => {
    if (!activeOrg || !accessToken || !activeProject?.id || !incident) return
    
    setActionLoading(action)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/incidents/${incident.id}/${action}`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      
      if (!res.ok) throw new Error(`Failed to ${action} incident`)
      
      const data = await res.json()
      setIncident(data.data || data)
      toast({
        title: `Incident ${action}d`,
        description: `Successfully ${action}d the incident.`,
        type: "success"
      })
    } catch (err) {
      if (err instanceof Error) {
        toast({
          title: "Action Failed",
          description: err.message,
          type: "error"
        })
      }
    } finally {
      setActionLoading(null)
    }
  }

  if (error) {
    return (
      <div className="space-y-6 animate-in fade-in">
        <Button variant="ghost" onClick={() => router.back()} className="mb-4">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back
        </Button>
        <div className="p-8 text-center bg-surface border border-border shadow-sm rounded-md">
          <AlertCircle className="h-8 w-8 text-danger mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Error Loading Incident</h2>
          <p className="text-muted-foreground">{error}</p>
        </div>
      </div>
    )
  }

  if (isLoading || !incident) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">{incident.title}</h1>
              <Badge variant={incident.status === 'RESOLVED' ? 'secondary' : 'danger'} className="uppercase text-[10px] font-bold">
                {incident.status}
              </Badge>
              <Badge variant="outline" className={`uppercase text-[10px] font-bold ${
                incident.severity === 'CRITICAL' ? 'border-danger text-danger' : 
                incident.severity === 'HIGH' ? 'border-orange-500 text-orange-500' : ''
              }`}>
                {incident.severity}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-1">ID: {incident.id}</p>
          </div>
        </div>
        
        {activeOrg?.role !== 'VIEWER' && (
          <div className="flex items-center gap-2">
            {incident.status === 'OPEN' && (
              <Button 
                variant="outline" 
                onClick={() => handleAction('acknowledge')}
                disabled={!!actionLoading}
              >
                {actionLoading === 'acknowledge' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                Acknowledge
              </Button>
            )}
            {(incident.status === 'OPEN' || incident.status === 'ACKNOWLEDGED') && (
              <Button 
                variant="default"
                onClick={() => handleAction('resolve')}
                disabled={!!actionLoading}
              >
                {actionLoading === 'resolve' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                Resolve
              </Button>
            )}
            {incident.status === 'RESOLVED' && (
              <Button 
                variant="outline"
                onClick={() => handleAction('reopen')}
                disabled={!!actionLoading}
              >
                {actionLoading === 'reopen' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
                Reopen
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <div className="bg-surface border border-border shadow-sm rounded-md p-6">
            <h3 className="text-lg font-semibold mb-4 border-b pb-2">Description</h3>
            <div className="prose prose-sm dark:prose-invert max-w-none">
              {incident.description ? (
                <p className="whitespace-pre-wrap">{incident.description}</p>
              ) : (
                <p className="text-muted-foreground italic">No description provided.</p>
              )}
            </div>
          </div>
        </div>
        
        <div className="space-y-6">
          <div className="bg-surface border border-border shadow-sm rounded-md p-6">
            <h3 className="text-lg font-semibold mb-4 border-b pb-2">Details</h3>
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground flex items-center gap-2"><Activity className="h-4 w-4" /> Metric</span>
                <span className="font-mono bg-muted px-2 py-0.5 rounded">{incident.metric}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Direction</span>
                <span className="font-mono uppercase">{incident.direction}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground flex items-center gap-2"><AlertCircle className="h-4 w-4" /> Anomalies</span>
                <span className="font-semibold">{incident.anomalyCount}</span>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-border shadow-sm rounded-md p-6">
            <h3 className="text-lg font-semibold mb-4 border-b pb-2">Timeline</h3>
            <div className="space-y-4 text-sm">
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground flex items-center gap-2"><Clock className="h-4 w-4" /> Started At</span>
                <span>{new Date(incident.startedAt).toLocaleString()}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground flex items-center gap-2"><Clock className="h-4 w-4" /> Last Seen</span>
                <span>{new Date(incident.lastSeenAt).toLocaleString()}</span>
              </div>
              {incident.acknowledgedAt && (
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground flex items-center gap-2"><CheckCircle className="h-4 w-4" /> Acknowledged</span>
                  <span>{new Date(incident.acknowledgedAt).toLocaleString()}</span>
                </div>
              )}
              {incident.resolvedAt && (
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-success" /> Resolved</span>
                  <span>{new Date(incident.resolvedAt).toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
