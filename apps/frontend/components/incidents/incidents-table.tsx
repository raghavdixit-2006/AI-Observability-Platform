import * as React from "react"
import Link from "next/link"
import { Incident } from "@/types"
import { Badge } from "@/components/ui/badge"
import { ChevronRight } from "lucide-react"

export function IncidentsTable({ 
  incidents, 
  isLoading 
}: { 
  incidents: Incident[]
  isLoading: boolean 
}) {
  if (isLoading) {
    return (
      <div className="w-full bg-surface border-2 border-border shadow-neo">
        <div className="h-14 border-b-2 border-border bg-muted"></div>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-16 border-b-2 border-border flex items-center px-6">
             <div className="h-4 w-full bg-muted rounded animate-pulse"></div>
          </div>
        ))}
      </div>
    )
  }

  if (incidents.length === 0) {
    return (
      <div className="w-full flex items-center justify-center bg-surface border-2 border-border p-12 shadow-neo">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Incidents Found</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto bg-background border-2 border-border shadow-neo">
      <table className="w-full text-sm text-left">
        <thead className="bg-surface text-muted-foreground uppercase font-bold border-b-2 border-border">
          <tr>
            <th className="px-6 py-4 whitespace-nowrap">ID</th>
            <th className="px-6 py-4 whitespace-nowrap">Severity</th>
            <th className="px-6 py-4 w-full whitespace-nowrap">Title</th>
            <th className="px-6 py-4 whitespace-nowrap">Status</th>
            <th className="px-6 py-4 whitespace-nowrap">Started At</th>
            <th className="px-6 py-4 text-right">Details</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          {incidents.map((incident, index) => (
            <tr 
              key={incident.id} 
              className={`group border-b-2 border-border hover:bg-muted/50 transition-colors cursor-pointer ${index === incidents.length - 1 ? 'border-b-0' : ''}`}
            >
              <td className="px-6 py-4 font-bold text-muted-foreground">
                <Link href={`/incidents/${incident.id}`} className="hover:underline hover:text-foreground">
                  #{incident.id.split('-').pop()}
                </Link>
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <Badge variant={incident.severity === 'CRITICAL' || incident.severity === 'FATAL' || incident.severity === 'ERROR' ? 'danger' : incident.severity === 'HIGH' || incident.severity === 'WARN' ? 'warning' : 'secondary'}>
                  {incident.severity}
                </Badge>
              </td>
              <td className="px-6 py-4 font-bold text-sm text-foreground truncate max-w-xs">
                {incident.title}
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <Badge variant={incident.status === 'RESOLVED' ? 'success' : incident.status === 'OPEN' ? 'danger' : 'info'}>
                  {incident.status}
                </Badge>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                {new Date(incident.startedAt).toLocaleString()}
              </td>
              <td className="px-6 py-4 text-right whitespace-nowrap">
                <Link href={`/incidents/${incident.id}`} className="inline-flex items-center text-muted-foreground group-hover:text-foreground font-bold uppercase transition-colors">
                  View <ChevronRight className="ml-1 h-4 w-4" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
