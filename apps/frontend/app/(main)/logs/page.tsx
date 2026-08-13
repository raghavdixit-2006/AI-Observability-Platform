"use client"

import * as React from "react"
import { LogsSidebar } from "@/components/logs/logs-sidebar"
import { LogsToolbar } from "@/components/logs/logs-toolbar"
import { LogsTable } from "@/components/logs/logs-table"
import { getLogs, LogFilter } from "@/lib/mock-api"
import { LogEntry, Severity } from "@/types"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight } from "lucide-react"

export default function LogsPage() {
  const [logs, setLogs] = React.useState<LogEntry[]>([])
  const [total, setTotal] = React.useState(0)
  const [isLoading, setIsLoading] = React.useState(true)
  
  // Filters
  const [query, setQuery] = React.useState("")
  const [selectedServices, setSelectedServices] = React.useState<string[]>([])
  const [selectedSeverities, setSelectedSeverities] = React.useState<Severity[]>([])
  const [page, setPage] = React.useState(1)

  // Use debounce for search query
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  
  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300)
    return () => clearTimeout(timer)
  }, [query])

  React.useEffect(() => {
    let isMounted = true

    async function fetchLogs() {
      setIsLoading(true)
      try {
        const filters: LogFilter = {
          query: debouncedQuery,
          services: selectedServices,
          severities: selectedSeverities,
          timeRange: "15m"
        }
        
        const res = await getLogs(page, filters)
        if (isMounted) {
          setLogs(res.data)
          setTotal(res.total)
        }
      } catch (error) {
        console.error("Failed to fetch logs", error)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchLogs()

    return () => { isMounted = false }
  }, [debouncedQuery, selectedServices, selectedSeverities, page])

  // Reset page to 1 when filters change
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1)
  }, [debouncedQuery, selectedServices, selectedSeverities])

  return (
    <div className="flex h-full w-full bg-background border border-border rounded shadow-sm overflow-hidden">
      <LogsSidebar 
        selectedServices={selectedServices}
        setSelectedServices={setSelectedServices}
        selectedSeverities={selectedSeverities}
        setSelectedSeverities={setSelectedSeverities}
      />
      
      <div className="flex-1 flex flex-col min-w-0">
        <LogsToolbar query={query} setQuery={setQuery} />
        
        <LogsTable logs={logs} isLoading={isLoading} />
        
        {/* Pagination */}
        <div className="h-10 border-t border-border bg-surface flex items-center justify-between px-4 shrink-0">
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            {total} Logs Found
          </span>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="icon" 
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1 || isLoading}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-xs font-medium w-16 text-center font-mono">PAGE {page}</span>
            <Button 
              variant="outline" 
              size="icon" 
              onClick={() => setPage(p => p + 1)}
              disabled={logs.length < 20 || isLoading} // 20 is pageSize
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
