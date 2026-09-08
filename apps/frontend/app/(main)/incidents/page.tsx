"use client"

import * as React from "react"
import { Incident, Project } from "@/types"
import { IncidentsFilters } from "@/components/incidents/incidents-filters"
import { IncidentsTable } from "@/components/incidents/incidents-table"
import { Button } from "@/components/ui/button"
import { Plus, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"

export default function IncidentsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  
  const [incidents, setIncidents] = React.useState<Incident[]>([])
  const [filter, setFilter] = React.useState<"ALL" | "OPEN_ACTIVE" | "RESOLVED">("ALL")
  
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
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        if (!res.ok) throw new Error("Failed to load projects")
        const raw = await res.json()
        const data = raw.data || raw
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
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        
        const params = new URLSearchParams()
        params.append("limit", "50")
        
        if (filter === "OPEN_ACTIVE") {
          params.append("status", "OPEN")
        } else if (filter === "RESOLVED") {
          params.append("status", "RESOLVED")
        }

        if (currentCursor) params.append("cursor", currentCursor)
        
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/incidents?${params.toString()}`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        
        if (!res.ok) throw new Error("Failed to fetch incidents")
        
        const raw = await res.json()
        const data = raw.data || raw
        
        if (isMounted) {
          if (Array.isArray(data)) {
            setIncidents(data)
            setNextCursor(null)
          } else if (data.items) {
            setIncidents(data.items)
            setNextCursor(data.nextCursor || null)
          } else {
            setIncidents([])
            setNextCursor(null)
          }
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
          <p className="text-muted-foreground font-mono">Track and manage system outages and operational incidents.</p>
        </div>
        <div className="flex items-center gap-4 w-full sm:w-auto">
          <select 
            className="h-10 w-full sm:w-64 border-2 border-border bg-background px-3 font-bold uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground shadow-neo-sm"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
          >
            <option value="" disabled>Select Project</option>
            {projects.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          
          <Button size="lg" className="font-bold uppercase shadow-neo-sm shrink-0 hidden sm:flex">
            <Plus className="h-5 w-5 mr-2" />
            Declare
          </Button>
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
            {incidents.length > 0 ? "Showing Incidents" : "No Incidents"}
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
