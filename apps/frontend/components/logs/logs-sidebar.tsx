import * as React from "react"
import { LogLevel } from "@/types"
import { Input } from "@/components/ui/input"

interface LogsSidebarProps {
  selectedService: string
  setSelectedService: (service: string) => void
  selectedLevel: string
  setSelectedLevel: (level: string) => void
}

const LEVELS: LogLevel[] = ["debug", "info", "warn", "error", "fatal"]

export function LogsSidebar({
  selectedService,
  setSelectedService,
  selectedLevel,
  setSelectedLevel
}: LogsSidebarProps) {
  
  return (
    <div className="w-56 border-r border-border bg-background flex-shrink-0 hidden md:block overflow-y-auto">
      <div className="p-4 border-b border-border">
        <h2 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Filters</h2>
      </div>
      
      <div className="p-4 border-b border-border">
        <h3 className="text-[10px] font-bold uppercase text-muted-foreground mb-3 tracking-widest">Service Name</h3>
        <Input
          placeholder="e.g. auth-service"
          value={selectedService}
          onChange={(e) => setSelectedService(e.target.value)}
          className="h-8 text-xs font-mono bg-surface border-border focus-visible:ring-1 focus-visible:ring-foreground"
        />
      </div>
      
      <div className="p-4 border-b border-border">
        <h3 className="text-[10px] font-bold uppercase text-muted-foreground mb-3 tracking-widest">Level</h3>
        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer group">
            <div className={`w-3.5 h-3.5 rounded-full border border-border flex items-center justify-center transition-colors ${selectedLevel === "" ? 'bg-foreground border-foreground' : 'bg-surface group-hover:border-muted-foreground'}`}>
              {selectedLevel === "" && <div className="w-1.5 h-1.5 bg-background rounded-full" />}
            </div>
            <input type="radio" className="hidden" name="level" checked={selectedLevel === ""} onChange={() => setSelectedLevel("")} />
            <span className={`text-xs font-mono select-none ${selectedLevel === "" ? 'text-foreground font-bold' : 'text-muted-foreground group-hover:text-foreground'}`}>ALL</span>
          </label>
          
          {LEVELS.map(level => (
            <label key={level} className="flex items-center gap-2 cursor-pointer group">
              <div className={`w-3.5 h-3.5 rounded-full border border-border flex items-center justify-center transition-colors ${selectedLevel === level ? 'bg-foreground border-foreground' : 'bg-surface group-hover:border-muted-foreground'}`}>
                {selectedLevel === level && <div className="w-1.5 h-1.5 bg-background rounded-full" />}
              </div>
              <input type="radio" className="hidden" name="level" checked={selectedLevel === level} onChange={() => setSelectedLevel(level)} />
              <span className={`text-xs font-mono uppercase select-none ${selectedLevel === level ? 'text-foreground font-bold' : 'text-muted-foreground group-hover:text-foreground'}`}>{level}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  )
}
