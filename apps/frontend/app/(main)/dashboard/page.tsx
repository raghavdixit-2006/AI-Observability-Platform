"use client"

import * as React from "react"
import Link from "next/link"
import { KpiCards } from "@/components/dashboard/kpi-cards"
import { SystemCharts } from "@/components/dashboard/system-charts"
import { RecentIncidents } from "@/components/dashboard/recent-incidents"
import { AnalyticsOverview, Incident, Project } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"
import { Button } from "@/components/ui/button"
import { Loader2, AlertCircle, Plus, FolderGit2 } from "lucide-react"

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
        const data = await api.projects.list(activeOrg.id)
        if (isMounted) {
          const list = data || []
          setProjects(list)
          if (list.length > 0) {
            setSelectedProjectId(prev => prev || list[0].id)
          } else {
            setIsLoading(false)
          }
        }
      } catch (err) {
        console.error("Failed to fetch projects", err)
        if (isMounted) setIsLoading(false)
      }
    }
    fetchProjects()
    return () => { isMounted = false }
  }, [activeOrg, accessToken])

  // Fetch analytics and incidents
  React.useEffect(() => {
    let isMounted = true

    async function loadDashboardData() {
      if (!activeOrg || !accessToken || !selectedProjectId) return
      
      setIsLoading(true)
      setError(null)
      
      try {
        const [analyticsData, incidentsRes] = await Promise.all([
          api.analytics.overview(activeOrg.id, selectedProjectId),
          api.incidents.list(activeOrg.id, selectedProjectId, { limit: 5 })
        ])

        if (isMounted) {
          setAnalytics(analyticsData)
          const items = incidentsRes.items || []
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
        
        {projects.length > 0 && (
          <div className="w-full sm:w-64">
            <select 
              className="h-10 w-full border-2 border-border bg-background px-3 font-bold uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground shadow-neo-sm"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        )}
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
      ) : projects.length === 0 ? (
        <div className="p-12 text-center bg-surface border-2 border-border shadow-neo space-y-4">
          <FolderGit2 className="h-10 w-10 mx-auto text-muted-foreground" />
          <h2 className="text-xl font-bold uppercase">No Projects Created Yet</h2>
          <p className="text-sm font-mono text-muted-foreground max-w-md mx-auto">
            Create a project in {activeOrg.name} to start ingesting logs, detecting anomalies, and monitoring incidents.
          </p>
          <Link href="/projects">
            <Button className="font-bold uppercase mt-2">
              <Plus className="h-4 w-4 mr-2" /> Create First Project
            </Button>
          </Link>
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
