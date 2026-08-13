import * as React from "react"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { DashboardSummary } from "@/types"
import { ArrowUp, ArrowDown } from "lucide-react"

export function KpiCards({ data }: { data: DashboardSummary }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <KpiCard title="Logs / Min" value={data.logsPerMinute} trend={data.logsTrend} />
      <KpiCard title="Errors" value={data.errors} trend={data.errorsTrend} />
      <KpiCard title="Active Incidents" value={data.activeIncidents} />
      <KpiCard title="Error Rate" value={`${data.errorRate}%`} trend={data.errorRateTrend} />
    </div>
  )
}

function KpiCard({ title, value, trend }: { title: string, value: string | number, trend?: number }) {
  const isNegative = trend !== undefined && trend < 0

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm uppercase text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-2">
          <span className="text-4xl font-bold font-mono tracking-tighter">{value}</span>
          {trend !== undefined && (
            <span className={`flex items-center text-sm font-bold mb-1 ${isNegative ? 'text-success' : 'text-danger'}`}>
              {trend > 0 ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
              {Math.abs(trend)}%
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
