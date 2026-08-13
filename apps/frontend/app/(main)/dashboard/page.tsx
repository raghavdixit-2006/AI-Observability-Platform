import * as React from "react"
import { getDashboardSummary, getRecentIncidents, getChartData } from "@/lib/mock-api"
import { KpiCards } from "@/components/dashboard/kpi-cards"
import { SystemCharts } from "@/components/dashboard/system-charts"
import { RecentIncidents } from "@/components/dashboard/recent-incidents"

export default async function DashboardPage() {
  const [summary, incidents, chartData] = await Promise.all([
    getDashboardSummary(),
    getRecentIncidents(),
    getChartData()
  ])

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold uppercase tracking-tight">System Overview</h1>
        <p className="text-muted-foreground font-mono">Live system health and operational metrics.</p>
      </header>

      <KpiCards data={summary} />
      
      <SystemCharts data={chartData} />
      
      <RecentIncidents incidents={incidents} />
    </div>
  )
}
