"use client"

import * as React from "react"
import { getAllIncidents } from "@/lib/mock-api"
import { Incident } from "@/types"
import { IncidentsFilters } from "@/components/incidents/incidents-filters"
import { IncidentsTable } from "@/components/incidents/incidents-table"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"

export default function IncidentsPage() {
  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [filter, setFilter] = React.useState<"ALL" | "OPEN_ACTIVE" | "RESOLVED">("ALL")
  const [isLoading, setIsLoading] = React.useState(true)

  React.useEffect(() => {
    let isMounted = true

    async function loadIncidents() {
      setIsLoading(true)
      try {
        const data = await getAllIncidents(filter)
        if (isMounted) setIncidents(data)
      } catch (error) {
        console.error("Failed to load incidents", error)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadIncidents()

    return () => { isMounted = false }
  }, [filter])

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Incidents</h1>
          <p className="text-muted-foreground font-mono">Track and manage system outages and operational incidents.</p>
        </div>
        <Button size="lg" className="font-bold uppercase shadow-neo-sm">
          <Plus className="h-5 w-5 mr-2" />
          Declare Incident
        </Button>
      </header>

      <div>
        <IncidentsFilters filter={filter} setFilter={setFilter} />
        <IncidentsTable incidents={incidents} isLoading={isLoading} />
      </div>
    </div>
  )
}
