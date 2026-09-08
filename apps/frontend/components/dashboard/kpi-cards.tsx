import * as React from "react"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { AnalyticsOverview } from "@/types"

export function KpiCards({ data, activeIncidents }: { data: AnalyticsOverview | null, activeIncidents: number }) {
  const errors = data ? data.levels.error + data.levels.fatal : 0
  
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <KpiCard title="Total Logs" value={data ? data.totalLogs : 0} />
      <KpiCard title="Errors" value={errors} />
      <KpiCard title="Active Incidents" value={activeIncidents} />
      <KpiCard title="Error Rate" value={`${data ? (data.errorRate * 100).toFixed(2) : 0}%`} />
    </div>
  )
}

function KpiCard({ title, value }: { title: string, value: string | number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm uppercase text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-2">
          <span className="text-4xl font-bold font-mono tracking-tighter">{value}</span>
        </div>
      </CardContent>
    </Card>
  )
}
