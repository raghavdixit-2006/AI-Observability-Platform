import * as React from "react"
import { Alert } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { BellOff, Pencil, Clock } from "lucide-react"

export function AlertsTable({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface border-2 border-border p-12 shadow-neo">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Alerts Configured</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto bg-background border-2 border-border shadow-neo">
      <table className="w-full text-sm text-left">
        <thead className="bg-surface text-muted-foreground uppercase font-bold border-b-2 border-border">
          <tr>
            <th className="px-6 py-4 whitespace-nowrap">Name</th>
            <th className="px-6 py-4 whitespace-nowrap">Status</th>
            <th className="px-6 py-4 whitespace-nowrap">Condition</th>
            <th className="px-6 py-4 whitespace-nowrap">Service</th>
            <th className="px-6 py-4 whitespace-nowrap">Last Triggered</th>
            <th className="px-6 py-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          {alerts.map((alert, index) => (
            <tr 
              key={alert.id} 
              className={`border-b-2 border-border hover:bg-muted/50 transition-colors ${index === alerts.length - 1 ? 'border-b-0' : ''}`}
            >
              <td className="px-6 py-4 font-bold text-sm text-foreground">
                {alert.name}
              </td>
              <td className="px-6 py-4 whitespace-nowrap">
                <Badge 
                  variant={
                    alert.status === 'FIRING' ? 'danger' 
                    : alert.status === 'MUTED' ? 'secondary' 
                    : 'success'
                  }
                >
                  {alert.status}
                </Badge>
              </td>
              <td className="px-6 py-4 whitespace-nowrap font-bold">
                {alert.condition}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-muted-foreground font-bold uppercase">
                {alert.service}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                {alert.lastTriggered ? (
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(alert.lastTriggered).toLocaleString()}
                  </span>
                ) : (
                  "Never"
                )}
              </td>
              <td className="px-6 py-4 text-right whitespace-nowrap">
                <div className="flex items-center justify-end gap-2">
                  <Button variant="outline" size="sm" className="font-bold uppercase h-8 px-2">
                    <BellOff className="h-3 w-3 mr-1" />
                    Mute
                  </Button>
                  <Button variant="outline" size="sm" className="font-bold uppercase h-8 px-2">
                    <Pencil className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
