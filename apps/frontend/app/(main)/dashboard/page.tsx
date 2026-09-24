"use client"

import * as React from "react"
import { KpiCards } from "@/components/dashboard/kpi-cards"
import { SystemCharts } from "@/components/dashboard/system-charts"
import { RecentIncidents } from "@/components/dashboard/recent-incidents"
import { AnalyticsOverview, Incident } from "@/types"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import { Loader2, AlertCircle } from "lucide-react"

export default function DashboardPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const { activeProject } = useProject()
  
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
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const headers = { "Authorization": `Bearer ${accessToken}` }

        const [analyticsRes, incidentsRes] = await Promise.all([
          fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/analytics/overview`, { headers }),
          fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/incidents?limit=5&status=OPEN`, { headers })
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
          
          setActiveIncidentsCount(items.length)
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
          <p className="text-sm text-muted-foreground">Live system health and operational metrics for {activeProject.name}.</p>
        </div>
      </header>

      {error && (
        <div className="p-4 bg-danger/10 border border-danger text-danger font-bold uppercase flex items-center gap-2 shadow-sm">
          <AlertCircle className="h-5 w-5 shrink-0" /> {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-64 border border-border bg-surface shadow-sm">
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
