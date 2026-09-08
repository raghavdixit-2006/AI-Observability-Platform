import * as React from "react"
import { LogEntry } from "@/types"
import { ChevronRight, ChevronDown } from "lucide-react"

export function LogsTable({ 
  logs, 
  isLoading 
}: { 
  logs: LogEntry[]
  isLoading: boolean 
}) {
  const [expandedRow, setExpandedRow] = React.useState<string | null>(null)

  const toggleRow = (id: string) => {
    setExpandedRow(prev => prev === id ? null : id)
  }

  const getStatusColor = (status?: number) => {
    if (!status) return "text-muted-foreground"
    if (status >= 200 && status < 300) return "text-success"
    if (status >= 300 && status < 400) return "text-info"
    if (status >= 400 && status < 500) return "text-warning"
    if (status >= 500) return "text-danger"
    return "text-muted-foreground"
  }

  const getLevelBadgeColor = (level: string) => {
    const l = level.toLowerCase()
    if (l === "fatal" || l === "error") return "bg-danger text-danger-foreground border-danger"
    if (l === "warn") return "bg-warning text-warning-foreground border-warning"
    if (l === "info") return "bg-info text-info-foreground border-info"
    return "bg-surface text-muted-foreground border-border"
  }

  if (isLoading) {
    return (
      <div className="flex-1 p-0 flex flex-col">
        {Array.from({ length: 15 }).map((_, i) => (
          <div key={i} className="w-full h-8 border-b border-border bg-background animate-pulse"></div>
        ))}
      </div>
    )
  }

  if (logs.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="text-center space-y-1">
          <p className="text-sm font-medium uppercase tracking-wider text-muted-foreground">No Logs Found</p>
          <p className="text-xs text-muted-foreground">Adjust your filters to see more results.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-auto bg-background">
      <table className="w-full text-left border-collapse relative">
        <thead className="bg-surface text-muted-foreground text-[10px] uppercase font-medium tracking-wider sticky top-0 z-10 shadow-[0_1px_0_var(--border)]">
          <tr>
            <th className="px-3 py-2 w-6"></th>
            <th className="px-3 py-2 whitespace-nowrap">Time</th>
            <th className="px-3 py-2 whitespace-nowrap">Level</th>
            <th className="px-3 py-2 whitespace-nowrap">Service</th>
            <th className="px-3 py-2 whitespace-nowrap">Trace ID</th>
            <th className="px-3 py-2 w-full">Message</th>
          </tr>
        </thead>
        <tbody className="text-xs font-mono">
          {logs.map(log => {
            const isExpanded = expandedRow === log.id
            return (
              <React.Fragment key={log.id}>
                <tr 
                  className={`border-b border-border hover:bg-muted/30 cursor-pointer transition-colors ${isExpanded ? 'bg-muted/50' : ''}`}
                  onClick={() => toggleRow(log.id)}
                >
                  <td className="px-3 py-1.5 text-muted-foreground/50">
                    {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground">
                    {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 })}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    <div className={`text-[9px] px-1.5 py-0.5 leading-none rounded-[2px] border inline-block uppercase ${getLevelBadgeColor(log.level)}`}>
                      {log.level}
                    </div>
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    <span className="text-muted-foreground">{log.service}</span>
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap text-muted-foreground truncate max-w-[150px]">
                    {log.traceId || "-"}
                  </td>
                  <td className="px-3 py-1.5 truncate max-w-md text-foreground">
                    <span className="truncate">{log.message}</span>
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="border-b border-border bg-surface">
                    <td colSpan={6} className="p-0">
                      <div className="p-4 border-l-2 border-l-info m-2 bg-background border border-border rounded">
                        <div className="flex flex-col gap-4">
                          {(log.traceId || log.spanId) && (
                            <div className="flex gap-6 text-xs text-muted-foreground">
                              {log.traceId && <div><span className="font-bold">Trace ID:</span> {log.traceId}</div>}
                              {log.spanId && <div><span className="font-bold">Span ID:</span> {log.spanId}</div>}
                            </div>
                          )}
                          <div className="overflow-x-auto">
                            <pre className="text-muted-foreground text-[11px] leading-relaxed">
                              {JSON.stringify(log.attributes || {}, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
