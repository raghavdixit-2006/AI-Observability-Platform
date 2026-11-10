"use client"

import * as React from "react"
import { Incident, Project } from "@/types"
import { IncidentsFilters, IncidentFilterOption } from "@/components/incidents/incidents-filters"
import { IncidentsTable } from "@/components/incidents/incidents-table"
import { Button } from "@/components/ui/button"
import { AlertCircle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"

export default function IncidentsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  
  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [filter, setFilter] = React.useState<IncidentFilterOption>("ALL")
  
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  // Pagination
  const [cursorStack, setCursorStack] = React.useState<string[]>([])
  const [nextCursor, setNextCursor] = React.useState<string | null>(null)
  const [currentCursor, setCurrentCursor] = React.useState<string | undefined>(undefined)

  // Fetch projects on mount
  React.useEffect(() => {
    let isMounted = true
    const fetchProjects = async () => {
      if (!activeOrg || !accessToken) return
      try {
        const data = await api.projects.list(activeOrg.id)
        if (isMounted) {
          setProjects(data || [])
          if (data && data.length > 0 && !selectedProjectId) {
            setSelectedProjectId(data[0].id)
          } else if (data && data.length === 0) {
            setIsLoading(false)
          }
        }
      } catch (err) {
        console.error("Failed to fetch projects", err)
      }
    }
    fetchProjects()
    return () => { isMounted = false }
  }, [activeOrg, accessToken, selectedProjectId])

  // Reset pagination on filter or project change
  React.useEffect(() => {
    setCursorStack([])
    setCurrentCursor(undefined)
    setNextCursor(null)
  }, [filter, selectedProjectId])

  // Fetch incidents
  React.useEffect(() => {
    let isMounted = true

    async function loadIncidents() {
      if (!activeOrg || !accessToken || !selectedProjectId) return
      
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

        const data = await api.incidents.list(activeOrg.id, selectedProjectId, queryParams)
        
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
  }, [filter, currentCursor, selectedProjectId, activeOrg, accessToken])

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
        <div className="text-center p-6 bg-surface border-2 border-border shadow-neo">
          <p className="font-bold uppercase text-muted-foreground">No Organization Selected</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Incidents</h1>
          <p className="text-muted-foreground font-mono">Track and manage system outages, anomalies, and operational incidents.</p>
        </div>
        <div className="flex items-center gap-4 w-full sm:w-auto">
          {projects.length > 0 && (
            <select 
              className="h-10 w-full sm:w-64 border-2 border-border bg-background px-3 font-bold uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground shadow-neo-sm"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </div>
      </header>

      {error && (
        <div className="p-3 bg-danger/10 border-2 border-danger text-danger font-bold uppercase text-xs flex items-center gap-2 shadow-neo-sm">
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
