import * as React from "react"
import { Button } from "@/components/ui/button"

export type IncidentFilterOption = "ALL" | "OPEN" | "ACKNOWLEDGED" | "RESOLVED"

export function IncidentsFilters({ 
  filter, 
  setFilter 
}: { 
  filter: IncidentFilterOption
  setFilter: (f: IncidentFilterOption) => void 
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-6">
      <Button 
        variant={filter === "ALL" ? "default" : "outline"} 
        onClick={() => setFilter("ALL")}
        className="font-bold uppercase text-xs"
      >
        All Incidents
      </Button>
      <Button 
        variant={filter === "OPEN" ? "default" : "outline"} 
        onClick={() => setFilter("OPEN")}
        className="font-bold uppercase text-xs"
      >
        Open (Active)
      </Button>
      <Button 
        variant={filter === "ACKNOWLEDGED" ? "default" : "outline"} 
        onClick={() => setFilter("ACKNOWLEDGED")}
        className="font-bold uppercase text-xs"
      >
        Acknowledged
      </Button>
      <Button 
        variant={filter === "RESOLVED" ? "default" : "outline"} 
        onClick={() => setFilter("RESOLVED")}
        className="font-bold uppercase text-xs"
      >
        Resolved
      </Button>
    </div>
  )
}
