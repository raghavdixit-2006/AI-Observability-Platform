import * as React from "react"
import { Button } from "@/components/ui/button"

type FilterOption = "ALL" | "OPEN_ACTIVE" | "RESOLVED"

export function IncidentsFilters({ 
  filter, 
  setFilter 
}: { 
  filter: FilterOption
  setFilter: (f: FilterOption) => void 
}) {
  return (
    <div className="flex items-center gap-2 mb-6">
      <Button 
        variant={filter === "ALL" ? "default" : "outline"} 
        onClick={() => setFilter("ALL")}
        className="font-bold uppercase"
      >
        All
      </Button>
      <Button 
        variant={filter === "OPEN_ACTIVE" ? "default" : "outline"} 
        onClick={() => setFilter("OPEN_ACTIVE")}
        className="font-bold uppercase"
      >
        Active
      </Button>
      <Button 
        variant={filter === "RESOLVED" ? "default" : "outline"} 
        onClick={() => setFilter("RESOLVED")}
        className="font-bold uppercase"
      >
        Resolved
      </Button>
    </div>
  )
}
