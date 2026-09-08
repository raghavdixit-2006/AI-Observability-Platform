import * as React from "react"
import Link from "next/link"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Incident } from "@/types"
import { ChevronRight } from "lucide-react"

export function RecentIncidents({ incidents }: { incidents: Incident[] }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between border-b-2 border-border pb-4">
        <CardTitle>RECENT INCIDENTS</CardTitle>
        <Link href="/incidents" className="text-sm font-bold uppercase hover:underline text-accent">
          View All Incidents
        </Link>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted text-muted-foreground uppercase font-bold border-b-2 border-border">
              <tr>
                <th className="px-6 py-3">Severity</th>
                <th className="px-6 py-3">Title</th>
                <th className="px-6 py-3">Metric</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident, index) => (
                <tr 
                  key={incident.id} 
                  className={`group border-b-2 border-border hover:bg-muted/50 transition-colors ${index === incidents.length - 1 ? 'border-b-0' : ''}`}
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Badge variant={incident.severity === 'CRITICAL' || incident.severity === 'FATAL' || incident.severity === 'ERROR' ? 'danger' : incident.severity === 'HIGH' || incident.severity === 'WARN' ? 'warning' : 'secondary'}>
                      {incident.severity}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 font-bold">
                    {incident.title}
                  </td>
                  <td className="px-6 py-4 font-mono text-muted-foreground uppercase text-xs">
                    {incident.metric} <span className="font-bold">{incident.direction === 'UP' ? '↑' : '↓'}</span>
                  </td>
                  <td className="px-6 py-4">
                    <Badge variant={incident.status === 'RESOLVED' ? 'success' : incident.status === 'OPEN' ? 'danger' : 'info'}>
                      {incident.status}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link href={`/incidents/${incident.id}`} className="inline-flex items-center text-muted-foreground group-hover:text-foreground font-bold uppercase">
                      View <ChevronRight className="ml-1 h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
              
              {incidents.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground font-bold uppercase">
                    No active incidents
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  )
}
