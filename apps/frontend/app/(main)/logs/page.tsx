"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { LogsSidebar } from "@/components/logs/logs-sidebar"
import { LogsToolbar } from "@/components/logs/logs-toolbar"
import { LogsTable } from "@/components/logs/logs-table"
import { AiLogTester } from "@/components/logs/ai-log-tester"
import { LogEntry, Project } from "@/types"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, AlertCircle } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"

export default function LogsPage() {
  const searchParams = useSearchParams()
  const initialFrom = searchParams.get("from") || undefined
  const initialTo = searchParams.get("to") || undefined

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
  const [cursorStack, setCursorStack] = React.useState<string[]>([])
  const [nextCursor, setNextCursor] = React.useState<string | null>(null)
  const [currentCursor, setCurrentCursor] = React.useState<string | undefined>(undefined)

  // Use debounce for search query
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  
  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 400)
    return () => clearTimeout(timer)
  }, [query])

  // Fetch projects on mount
  React.useEffect(() => {
    let isMounted = true
    const fetchProjects = async () => {
      if (!activeOrg || !accessToken) return
      try {
        const data = await api.projects.list(activeOrg.id)
        if (isMounted) {
          const list = data || []
          setProjects(list)
          if (list.length > 0 && !selectedProjectId) {
            setSelectedProjectId(list[0].id)
          } else if (list.length === 0) {
            setIsLoading(false)
          }
        }
      } catch (err) {
        console.error("Failed to load projects", err)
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
        const data = await api.logs.query(activeOrg.id, selectedProjectId, {
          search: debouncedQuery || undefined,
          service: selectedService || undefined,
          level: selectedLevel || undefined,
          cursor: currentCursor,
          from: initialFrom,
          to: initialTo,
          limit: 50,
        })
        
        if (isMounted) {
          setLogs(data.items || [])
          setNextCursor(data.nextCursor || null)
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
  }, [debouncedQuery, selectedService, selectedLevel, currentCursor, selectedProjectId, activeOrg, accessToken, initialFrom, initialTo])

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

        {(initialFrom || initialTo) && (
          <div className="px-3 py-1.5 bg-accent/10 border-b border-border text-[11px] font-mono flex items-center justify-between">
            <span>Filtered to incident window: {initialFrom ? new Date(initialFrom).toLocaleTimeString() : ""} - {initialTo ? new Date(initialTo).toLocaleTimeString() : ""}</span>
            <Button variant="ghost" size="sm" className="h-5 text-[10px] px-1 font-bold" onClick={() => window.location.href = "/logs"}>
              Clear Window
            </Button>
          </div>
        )}
        
        {error && (
          <div className="p-3 m-3 bg-danger/10 border-2 border-danger text-danger font-bold uppercase text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <LogsTable logs={logs} isLoading={isLoading} />
        
        {/* Pagination */}
        <div className="h-10 border-t border-border bg-surface flex items-center justify-between px-4 shrink-0">
          <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
            {logs.length > 0 ? `Showing ${logs.length} Logs` : "No Logs"}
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
