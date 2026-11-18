"use client"

import * as React from "react"
import { Incident } from "@/types"
import { IncidentsFilters, IncidentFilterOption } from "@/components/incidents/incidents-filters"
import { IncidentsTable } from "@/components/incidents/incidents-table"
import { Button } from "@/components/ui/button"
import { AlertCircle, ChevronLeft, ChevronRight } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import { api } from "@/lib/api-client"

export default function IncidentsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const { activeProject } = useProject()

  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [filter, setFilter] = React.useState<IncidentFilterOption>("ALL")
  
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  // Pagination
  const [cursorStack, setCursorStack] = React.useState<string[]>([])
  const [nextCursor, setNextCursor] = React.useState<string | null>(null)
  const [currentCursor, setCurrentCursor] = React.useState<string | undefined>(undefined)

  const handleFiltersChange = React.useCallback(() => {
    setCursorStack([])
    setCurrentCursor(undefined)
    setNextCursor(null)
  }, [])

  const prevDepsRef = React.useRef({ filter, activeProjectId: activeProject?.id })
  if (
    prevDepsRef.current.filter !== filter ||
    prevDepsRef.current.activeProjectId !== activeProject?.id
  ) {
    prevDepsRef.current = { filter, activeProjectId: activeProject?.id }
    handleFiltersChange()
  }

  // Fetch incidents
  React.useEffect(() => {
    let isMounted = true

    async function loadIncidents() {
      if (!activeOrg || !accessToken || !activeProject?.id) {
        if (isMounted) setIsLoading(false)
        return
      }
      
      setIsLoading(true)
      setError(null)

      try {
        const queryParams: { status?: string; cursor?: string; limit?: number } = { limit: 50 }
        if (filter !== "ALL") {
          queryParams.status = filter
        }
        if (currentCursor) {
          queryParams.cursor = currentCursor
        }

        const data = await api.incidents.list(activeOrg.id, activeProject.id, queryParams)
        
        if (isMounted) {
          setIncidents(data.items || [])
          setNextCursor(data.nextCursor || null)
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(err.message)
          setIncidents([])
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadIncidents()

    return () => { isMounted = false }
  }, [filter, currentCursor, activeProject?.id, activeOrg, accessToken])

  const handleNextPage = () => {
    if (nextCursor) {
      setCursorStack(prev => [...prev, currentCursor || ""])
      setCurrentCursor(nextCursor)
    }
  }

  const handlePrevPage = () => {
    if (cursorStack.length > 0) {
      const newStack = [...cursorStack]
      const prevCursor = newStack.pop()
      setCursorStack(newStack)
      setCurrentCursor(prevCursor === "" ? undefined : prevCursor)
    }
  }

  if (!activeOrg) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <div className="text-center p-6 bg-surface border border-border shadow-sm rounded-md">
          <p className="font-medium text-muted-foreground">No Organization Selected</p>
        </div>
      </div>
    )
  }

  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <div className="text-center p-6 bg-surface border border-border shadow-sm rounded-md">
          <p className="font-medium text-muted-foreground">No Project Selected</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Incidents</h1>
          <p className="text-sm text-muted-foreground font-mono">Track and manage system outages and operational incidents for {activeProject.name}.</p>
        </div>
      </header>

      {error && (
        <div className="p-3 bg-danger/10 border border-danger text-danger font-bold uppercase text-xs flex items-center gap-2 shadow-sm rounded-md">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="space-y-4">
        <IncidentsFilters filter={filter} setFilter={setFilter} />
        <IncidentsTable incidents={incidents} isLoading={isLoading} />
        
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
            {incidents.length > 0 ? `Showing ${incidents.length} Incidents` : "No Incidents"}
          </span>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="icon" 
              onClick={handlePrevPage}
              disabled={cursorStack.length === 0 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-[10px] font-bold text-muted-foreground font-mono px-2">PAGE {cursorStack.length + 1}</span>
            <Button 
              variant="outline" 
              size="icon" 
              onClick={handleNextPage}
              disabled={!nextCursor || isLoading}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
