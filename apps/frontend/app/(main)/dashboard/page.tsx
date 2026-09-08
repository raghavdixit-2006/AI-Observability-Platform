"use client"

import * as React from "react"
import { KpiCards } from "@/components/dashboard/kpi-cards"
import { SystemCharts } from "@/components/dashboard/system-charts"
import { RecentIncidents } from "@/components/dashboard/recent-incidents"
import { AnalyticsOverview, Incident, Project } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { Loader2, AlertCircle } from "lucide-react"

export default function DashboardPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  
  const [analytics, setAnalytics] = React.useState<AnalyticsOverview | null>(null)
  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [activeIncidentsCount, setActiveIncidentsCount] = React.useState(0)
  
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  // Fetch projects on mount
  React.useEffect(() => {
    let isMounted = true
    const fetchProjects = async () => {
      if (!activeOrg || !accessToken) return
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        if (!res.ok) throw new Error("Failed to load projects")
        const raw = await res.json()
        const data = raw.data || raw
        if (isMounted) {
          setProjects(data || [])
          if (data && data.length > 0 && !selectedProjectId) {
            setSelectedProjectId(data[0].id)
          } else if (data && data.length === 0) {
            setIsLoading(false)
          }
        }
      } catch (err) {
        console.error("Failed to fetch projects", err)
      }
    }
    fetchProjects()
    return () => { isMounted = false }
  }, [activeOrg, accessToken, selectedProjectId])

  // Fetch analytics and incidents
  React.useEffect(() => {
    let isMounted = true

    async function loadDashboardData() {
      if (!activeOrg || !accessToken || !selectedProjectId) return
      
      setIsLoading(true)
      setError(null)
      
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const headers = { "Authorization": `Bearer ${accessToken}` }

        const [analyticsRes, incidentsRes] = await Promise.all([
          fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/analytics/overview`, { headers }),
          fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/incidents?limit=5`, { headers })
        ])

        if (!analyticsRes.ok) throw new Error("Failed to fetch analytics")
        if (!incidentsRes.ok) throw new Error("Failed to fetch incidents")

        const analyticsRaw = await analyticsRes.json()
        const incidentsRaw = await incidentsRes.json()

        const analyticsData = analyticsRaw.data || analyticsRaw
        const incidentsData = incidentsRaw.data || incidentsRaw

        if (isMounted) {
          setAnalytics(analyticsData)
          
          const items = Array.isArray(incidentsData) ? incidentsData : (incidentsData.items || [])
          setIncidents(items)
          
          setActiveIncidentsCount(items.filter((i: Incident) => i.status === 'OPEN').length)
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(err.message)
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadDashboardData()

    return () => { isMounted = false }
  }, [activeOrg, accessToken, selectedProjectId])

  if (!activeOrg) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center p-6 bg-surface border-2 border-border shadow-neo">
          <p className="font-bold uppercase text-muted-foreground">No Organization Selected</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">System Overview</h1>
          <p className="text-muted-foreground font-mono">Live system health and operational metrics.</p>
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

      {error && (
        <div className="p-4 bg-danger/10 border-2 border-danger text-danger font-bold uppercase flex items-center gap-2 shadow-neo-sm">
          <AlertCircle className="h-5 w-5 shrink-0" /> {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-64 border-2 border-border bg-surface shadow-neo-sm">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <KpiCards data={analytics} activeIncidents={activeIncidentsCount} />
          
          {analytics && analytics.timeline && (
            <SystemCharts data={analytics.timeline} />
          )}
          
          <RecentIncidents incidents={incidents} />
        </>
      )}
    </div>
  )
}
