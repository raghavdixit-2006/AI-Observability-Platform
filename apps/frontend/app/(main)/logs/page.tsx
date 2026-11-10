"use client"

import * as React from "react"
import { LogsSidebar } from "@/components/logs/logs-sidebar"
import { LogsToolbar } from "@/components/logs/logs-toolbar"
import { LogsTable } from "@/components/logs/logs-table"
import { AiLogTester } from "@/components/logs/ai-log-tester"
import { LogEntry, Project } from "@/types"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, Loader2, AlertCircle } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"

export default function LogsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  // Data state
  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  const [logs, setLogs] = React.useState<LogEntry[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  
  // Filters
  const [query, setQuery] = React.useState("")
  const [selectedService, setSelectedService] = React.useState<string>("")
  const [selectedLevel, setSelectedLevel] = React.useState<string>("")
  
  // Pagination
  const [cursorStack, setCursorStack] = React.useState<string[]>([]) // stack of cursors to go back
  const [nextCursor, setNextCursor] = React.useState<string | null>(null)
  const [currentCursor, setCurrentCursor] = React.useState<string | undefined>(undefined)

  // Use debounce for search query
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  
  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 500)
    return () => clearTimeout(timer)
  }, [query])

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

  // Reset pagination when filters or project changes
  React.useEffect(() => {
    setCursorStack([])
    setCurrentCursor(undefined)
    setNextCursor(null)
  }, [debouncedQuery, selectedService, selectedLevel, selectedProjectId])

  // Fetch logs
  React.useEffect(() => {
    let isMounted = true

    async function fetchLogs() {
      if (!activeOrg || !accessToken || !selectedProjectId) {
        return
      }

      setIsLoading(true)
      setError(null)

      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        
        const params = new URLSearchParams()
        params.append("limit", "50")
        if (debouncedQuery) params.append("search", debouncedQuery)
        if (selectedService) params.append("service", selectedService)
        if (selectedLevel) params.append("level", selectedLevel)
        if (currentCursor) params.append("cursor", currentCursor)
        
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/logs?${params.toString()}`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        
        if (!res.ok) throw new Error("Failed to fetch logs")
        
        const raw = await res.json()
        const data = raw.data || raw
        
        if (isMounted) {
          if (Array.isArray(data)) {
            setLogs(data)
            setNextCursor(null)
          } else if (data.items) {
            setLogs(data.items)
            setNextCursor(data.nextCursor || null)
          } else {
            setLogs([])
            setNextCursor(null)
          }
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(err.message)
          setLogs([])
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchLogs()

    return () => { isMounted = false }
  }, [debouncedQuery, selectedService, selectedLevel, currentCursor, selectedProjectId, activeOrg, accessToken])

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
    <div className="flex h-full w-full bg-background border border-border rounded shadow-sm overflow-hidden">
      <LogsSidebar 
        selectedService={selectedService}
        setSelectedService={setSelectedService}
        selectedLevel={selectedLevel}
        setSelectedLevel={setSelectedLevel}
      />
      
      <div className="flex-1 flex flex-col min-w-0">
        <LogsToolbar 
          query={query} 
          setQuery={setQuery} 
          projects={projects}
          selectedProjectId={selectedProjectId}
          setSelectedProjectId={setSelectedProjectId}
        />

        <AiLogTester 
          orgId={activeOrg?.id || ""} 
          projectId={selectedProjectId} 
          accessToken={accessToken} 
        />
        
        {error && (
          <div className="p-3 m-3 bg-danger/10 border-2 border-danger text-danger font-bold uppercase text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <LogsTable logs={logs} isLoading={isLoading} />
        
        {/* Pagination */}
        <div className="h-10 border-t border-border bg-surface flex items-center justify-between px-4 shrink-0">
          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
            {logs.length > 0 ? "Showing Logs" : "No Logs"}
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
