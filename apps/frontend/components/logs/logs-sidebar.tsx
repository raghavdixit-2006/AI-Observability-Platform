import * as React from "react"
import { Severity } from "@/types"

interface LogsSidebarProps {
  selectedServices: string[]
  setSelectedServices: React.Dispatch<React.SetStateAction<string[]>>
  selectedSeverities: Severity[]
  setSelectedSeverities: React.Dispatch<React.SetStateAction<Severity[]>>
}

const SERVICES = ["auth-service", "payment-service", "postgres", "kafka-consumer", "notification-service"]
const SEVERITIES: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]

export function LogsSidebar({
  selectedServices,
  setSelectedServices,
  selectedSeverities,
  setSelectedSeverities
}: LogsSidebarProps) {
  
  const toggleService = (s: string) => {
    setSelectedServices(prev => 
      prev.includes(s) ? prev.filter(item => item !== s) : [...prev, s]
    )
  }

  const toggleSeverity = (s: Severity) => {
    setSelectedSeverities(prev => 
      prev.includes(s) ? prev.filter(item => item !== s) : [...prev, s]
    )
  }

  return (
    <div className="w-48 border-r border-border bg-background flex-shrink-0 hidden md:block overflow-y-auto">
      <div className="p-3 border-b border-border">
        <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Filters</h2>
      </div>
      
      <div className="p-3 border-b border-border">
        <h3 className="text-[10px] font-medium uppercase text-muted-foreground mb-2 tracking-widest">Service</h3>
        <div className="space-y-1.5">
          {SERVICES.map(service => (
            <label key={service} className="flex items-center gap-2 cursor-pointer group">
              <div 
                className={`w-3.5 h-3.5 border border-border flex items-center justify-center transition-colors rounded-sm ${selectedServices.includes(service) ? 'bg-foreground text-background border-foreground' : 'bg-surface group-hover:border-muted-foreground'}`}
              >
                {selectedServices.includes(service) && <div className="w-1.5 h-1.5 bg-background rounded-sm" />}
              </div>
              <input type="checkbox" className="hidden" checked={selectedServices.includes(service)} onChange={() => toggleService(service)} />
              <span className="text-xs font-mono truncate select-none text-muted-foreground group-hover:text-foreground">{service}</span>
            </label>
          ))}
        </div>
      </div>
      
      <div className="p-3 border-b border-border">
        <h3 className="text-[10px] font-medium uppercase text-muted-foreground mb-2 tracking-widest">Severity</h3>
        <div className="space-y-1.5">
          {SEVERITIES.map(severity => (
            <label key={severity} className="flex items-center gap-2 cursor-pointer group">
              <div 
                className={`w-3.5 h-3.5 border border-border flex items-center justify-center transition-colors rounded-sm ${selectedSeverities.includes(severity) ? 'bg-foreground text-background border-foreground' : 'bg-surface group-hover:border-muted-foreground'}`}
              >
                {selectedSeverities.includes(severity) && <div className="w-1.5 h-1.5 bg-background rounded-sm" />}
              </div>
              <input type="checkbox" className="hidden" checked={selectedSeverities.includes(severity)} onChange={() => toggleSeverity(severity)} />
              <span className="text-xs font-mono select-none text-muted-foreground group-hover:text-foreground">{severity}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  )
}
