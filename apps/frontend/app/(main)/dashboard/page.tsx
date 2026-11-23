"use client"

import * as React from "react"
import Link from "next/link"
import { KpiCards } from "@/components/dashboard/kpi-cards"
import { SystemCharts } from "@/components/dashboard/system-charts"
import { RecentIncidents } from "@/components/dashboard/recent-incidents"
import { AnalyticsOverview, Incident } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import { api } from "@/lib/api-client"
import { Button } from "@/components/ui/button"
import { Loader2, AlertCircle, Plus, FolderGit2 } from "lucide-react"

export default function DashboardPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const { projects, activeProject } = useProject()
  
  const [analytics, setAnalytics] = React.useState<AnalyticsOverview | null>(null)
  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [activeIncidentsCount, setActiveIncidentsCount] = React.useState(0)
  
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  // Fetch analytics and incidents
  React.useEffect(() => {
    let isMounted = true

    async function loadDashboardData() {
      if (!activeOrg || !accessToken || !activeProject?.id) {
        if (isMounted) setIsLoading(false)
        return
      }
      
      setIsLoading(true)
      setError(null)
      
      try {
        const [analyticsData, incidentsRes] = await Promise.all([
          api.analytics.overview(activeOrg.id, activeProject.id),
          api.incidents.list(activeOrg.id, activeProject.id, { limit: 5 })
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
  }, [activeOrg, accessToken, activeProject?.id])

  if (!activeOrg) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center p-6 bg-surface border border-border shadow-sm rounded-md">
          <p className="font-medium text-muted-foreground">No Organization Selected</p>
        </div>
      </div>
    )
  }

  if (!activeProject && projects.length === 0 && !isLoading) {
    return (
      <div className="p-12 text-center bg-surface border border-border shadow-sm rounded-md space-y-4 max-w-xl mx-auto my-12">
        <FolderGit2 className="h-10 w-10 mx-auto text-muted-foreground" />
        <h2 className="text-xl font-bold uppercase">No Projects Created Yet</h2>
        <p className="text-sm font-mono text-muted-foreground max-w-md mx-auto">
          Create a project in {activeOrg.name} to start ingesting logs, detecting anomalies, and monitoring incidents.
        </p>
        <Link href={`/organizations/${activeOrg.id}/projects`}>
          <Button className="font-bold uppercase mt-2">
            <Plus className="h-4 w-4 mr-2" /> Create First Project
          </Button>
        </Link>
      </div>
    )
  }

  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center p-6 bg-surface border border-border shadow-sm rounded-md">
          <p className="font-medium text-muted-foreground">No Project Selected</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">System Overview</h1>
          <p className="text-sm text-muted-foreground font-mono">Live system health and operational metrics for {activeProject.name}.</p>
        </div>
      </header>

      {error && (
        <div className="p-4 bg-danger/10 border border-danger text-danger font-medium flex items-center gap-2 shadow-sm rounded-md">
          <AlertCircle className="h-5 w-5 shrink-0" /> {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-64 border border-border bg-surface shadow-sm rounded-md">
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
