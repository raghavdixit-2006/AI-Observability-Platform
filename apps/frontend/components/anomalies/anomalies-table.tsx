"use client"

import * as React from "react"
import { Anomaly } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ChevronDown, ChevronRight, Bot, Loader2, AlertCircle } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import ReactMarkdown from 'react-markdown'

export function AnomaliesTable({ 
  anomalies, 
  isLoading,
  selectedProjectId
}: { 
  anomalies: Anomaly[]
  isLoading: boolean
  selectedProjectId: string
}) {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()

  const [expandedRow, setExpandedRow] = React.useState<string | null>(null)
  const [explanations, setExplanations] = React.useState<Record<string, string>>({})
  const [isExplaining, setIsExplaining] = React.useState<Record<string, boolean>>({})
  const [errors, setErrors] = React.useState<Record<string, string>>({})

  const toggleRow = (id: string) => {
    setExpandedRow(prev => prev === id ? null : id)
  }

  const handleExplain = async (e: React.MouseEvent, anomalyId: string) => {
    e.stopPropagation()
    if (!activeOrg || !accessToken || !selectedProjectId) return
    
    // Expand row if not already
    if (expandedRow !== anomalyId) {
      setExpandedRow(anomalyId)
    }

    if (explanations[anomalyId] || isExplaining[anomalyId]) return // Already fetched or fetching

    setIsExplaining(prev => ({ ...prev, [anomalyId]: true }))
    setErrors(prev => ({ ...prev, [anomalyId]: "" }))

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/anomalies/${anomalyId}/explanation`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      
      if (!res.ok) throw new Error("Failed to fetch AI explanation")
      
      const raw = await res.json()
      const data = raw.data || raw
      
      setExplanations(prev => ({ ...prev, [anomalyId]: data.explanation }))
    } catch (err) {
      if (err instanceof Error) {
        setErrors(prev => ({ ...prev, [anomalyId]: err.message }))
      }
    } finally {
      setIsExplaining(prev => ({ ...prev, [anomalyId]: false }))
    }
  }

  if (isLoading) {
    return (
      <div className="w-full bg-surface border-2 border-border shadow-neo">
        <div className="h-14 border-b-2 border-border bg-muted"></div>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-16 border-b-2 border-border flex items-center px-6">
             <div className="h-4 w-full bg-muted rounded animate-pulse"></div>
          </div>
        ))}
      </div>
    )
  }

  if (anomalies.length === 0) {
    return (
      <div className="w-full flex items-center justify-center bg-surface border-2 border-border p-12 shadow-neo">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Anomalies Found</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto bg-background border-2 border-border shadow-neo">
      <table className="w-full text-sm text-left">
        <thead className="bg-surface text-muted-foreground uppercase font-bold border-b-2 border-border">
          <tr>
            <th className="px-6 py-4 w-6"></th>
            <th className="px-6 py-4 whitespace-nowrap">Time</th>
            <th className="px-6 py-4 whitespace-nowrap">Severity</th>
            <th className="px-6 py-4 whitespace-nowrap">Metric</th>
            <th className="px-6 py-4 whitespace-nowrap">Deviation</th>
            <th className="px-6 py-4 w-full">Reason</th>
            <th className="px-6 py-4 text-right">AI</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          {anomalies.map((anomaly, index) => {
            const isExpanded = expandedRow === anomaly.anomalyId
            
            return (
              <React.Fragment key={anomaly.anomalyId}>
                <tr 
                  className={`group border-b-2 border-border hover:bg-muted/30 transition-colors cursor-pointer ${isExpanded ? 'bg-muted/50' : ''} ${index === anomalies.length - 1 && !isExpanded ? 'border-b-0' : ''}`}
                  onClick={() => toggleRow(anomaly.anomalyId)}
                >
                  <td className="px-6 py-4 text-muted-foreground">
                    {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                    {new Date(anomaly.timestamp).toLocaleString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', month: 'short', day: 'numeric' })}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Badge variant={anomaly.severity === 'CRITICAL' || anomaly.severity === 'FATAL' || anomaly.severity === 'ERROR' ? 'danger' : anomaly.severity === 'HIGH' || anomaly.severity === 'WARN' ? 'warning' : 'secondary'}>
                      {anomaly.severity}
                    </Badge>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap uppercase font-bold">
                    {anomaly.metric}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className="font-bold">{anomaly.direction === 'UP' ? '↑' : '↓'}</span> {Math.abs(anomaly.zScore).toFixed(1)}z
                  </td>
                  <td className="px-6 py-4 truncate max-w-md text-foreground">
                    {anomaly.reason}
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      className="h-8 font-bold text-[10px] uppercase gap-1"
                      onClick={(e) => handleExplain(e, anomaly.anomalyId)}
                      disabled={isExplaining[anomaly.anomalyId]}
                    >
                      {isExplaining[anomaly.anomalyId] ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Bot className="h-3.5 w-3.5 text-info" />
                      )}
                      Explain
                    </Button>
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="border-b-2 border-border bg-surface">
                    <td colSpan={7} className="p-0">
                      <div className="p-6 m-4 bg-background border-2 border-border">
                        <div className="flex flex-col gap-6">
                          <div className="flex gap-12 text-sm text-muted-foreground">
                            <div><span className="font-bold text-foreground">Observed Value:</span> {anomaly.value.toFixed(2)}</div>
                            <div><span className="font-bold text-foreground">Baseline Mean:</span> {anomaly.baselineMean.toFixed(2)}</div>
                            <div><span className="font-bold text-foreground">Baseline StdDev:</span> {anomaly.baselineStdDev.toFixed(2)}</div>
                            <div><span className="font-bold text-foreground">Deviation (z-score):</span> {anomaly.zScore.toFixed(2)}</div>
                          </div>
                          
                          <div className="space-y-3">
                            <h4 className="font-bold uppercase tracking-wider text-muted-foreground text-xs flex items-center gap-2">
                              <Bot className="h-4 w-4" /> AI Root Cause Analysis
                            </h4>
                            
                            {isExplaining[anomaly.anomalyId] && (
                              <div className="flex items-center gap-2 text-muted-foreground py-4">
                                <Loader2 className="h-4 w-4 animate-spin" /> Generating explanation...
                              </div>
                            )}
                            
                            {errors[anomaly.anomalyId] && (
                              <div className="p-3 bg-danger/10 border-2 border-danger text-danger font-bold text-xs flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" /> {errors[anomaly.anomalyId]}
                              </div>
                            )}
                            
                            {explanations[anomaly.anomalyId] && !isExplaining[anomaly.anomalyId] && (
                              <div className="prose prose-sm prose-invert max-w-none text-foreground font-sans bg-muted/30 p-4 border border-border rounded">
                                <ReactMarkdown>{explanations[anomaly.anomalyId]}</ReactMarkdown>
                              </div>
                            )}
                            
                            {!explanations[anomaly.anomalyId] && !isExplaining[anomaly.anomalyId] && !errors[anomaly.anomalyId] && (
                              <div className="text-muted-foreground py-2 text-xs">
                                Click "Explain" to get an AI-generated root cause analysis for this anomaly.
                              </div>
                            )}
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
