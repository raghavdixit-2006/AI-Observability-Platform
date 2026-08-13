import * as React from "react"
import { MonitoredService } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Activity, AlertTriangle, XCircle, ArrowRight } from "lucide-react"
import Link from "next/link"

export function ServiceCard({ service }: { service: MonitoredService }) {
  const getHealthIcon = () => {
    switch (service.health) {
      case "HEALTHY": return <Activity className="h-5 w-5 text-green-600" />
      case "DEGRADED": return <AlertTriangle className="h-5 w-5 text-yellow-600" />
      case "DOWN": return <XCircle className="h-5 w-5 text-red-600" />
    }
  }

  const getHealthVariant = () => {
    switch (service.health) {
      case "HEALTHY": return "success"
      case "DEGRADED": return "warning"
      case "DOWN": return "danger"
    }
  }

  return (
    <div className="bg-surface border-2 border-border p-6 shadow-neo hover:translate-y-[-2px] transition-transform flex flex-col h-full">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-xl font-bold uppercase truncate">{service.name}</h3>
          <p className="text-sm text-muted-foreground font-mono mt-1 line-clamp-2">{service.description}</p>
        </div>
        <div className="shrink-0 ml-4">
           {getHealthIcon()}
        </div>
      </div>

      <div className="mt-auto space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="p-3 border-2 border-border bg-background">
            <p className="text-xs text-muted-foreground uppercase font-bold mb-1">Error Rate</p>
            <p className="text-xl font-bold font-mono">
              {service.errorRate}%
            </p>
          </div>
          <div className="p-3 border-2 border-border bg-background">
            <p className="text-xs text-muted-foreground uppercase font-bold mb-1">Uptime</p>
            <p className="text-xl font-bold font-mono">
              {service.uptime}%
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <Badge variant={getHealthVariant()}>{service.health}</Badge>
          <Link href={`/projects/${service.id}`}>
             <Button variant="outline" size="sm" className="font-bold uppercase h-8 group">
               View <ArrowRight className="h-4 w-4 ml-1 group-hover:translate-x-1 transition-transform" />
             </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
