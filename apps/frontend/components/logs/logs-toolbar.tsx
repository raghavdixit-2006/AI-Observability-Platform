import * as React from "react"
import { Search, Clock, RefreshCw, ChevronDown } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import type { Project } from "@/types"

export function LogsToolbar({ 
  query, 
  setQuery,
  projects,
  selectedProjectId,
  setSelectedProjectId
}: { 
  query: string
  setQuery: (val: string) => void
  projects: Project[]
  selectedProjectId: string
  setSelectedProjectId: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-2 p-3 bg-surface border-b border-border shrink-0">
      <div className="flex flex-col sm:flex-row gap-2">
        <select 
          className="h-8 w-full sm:w-48 border border-border bg-background px-2 text-xs font-mono focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground uppercase"
          value={selectedProjectId}
          onChange={(e) => setSelectedProjectId(e.target.value)}
        >
          <option value="" disabled>Select Project</option>
          {projects.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>

        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
          <Input 
            className="pl-8 h-8 w-full bg-background shadow-none border-border font-mono text-xs focus-visible:ring-1" 
            placeholder="Search logs by message..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      
      <div className="flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[10px] font-mono font-medium text-muted-foreground border-border bg-background">
            <Clock className="mr-1.5 h-3 w-3" />
            Last 30m
            <ChevronDown className="ml-1.5 h-3 w-3" />
          </Button>
          
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[10px] font-mono font-medium text-muted-foreground border-border bg-background hidden sm:flex">
            Service
            <ChevronDown className="ml-1.5 h-3 w-3" />
          </Button>
          
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[10px] font-mono font-medium text-muted-foreground border-border bg-background hidden sm:flex">
            Level
            <ChevronDown className="ml-1.5 h-3 w-3" />
          </Button>
          
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[10px] font-mono font-medium text-muted-foreground border-border bg-background hidden sm:flex">
            Status
            <ChevronDown className="ml-1.5 h-3 w-3" />
          </Button>
          
          <div className="w-px h-4 bg-border mx-1 hidden sm:block"></div>
          
          <Button variant="ghost" size="sm" className="h-7 px-2.5 text-[10px] font-mono font-medium text-muted-foreground">
            Reset
          </Button>
        </div>
        
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-7 w-7 text-muted-foreground border-border bg-background">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="h-7 px-3 text-[10px] font-mono font-medium text-success border-border bg-background gap-1.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-success"></span>
            </span>
            LIVE
          </Button>
        </div>
      </div>
    </div>
  )
}
