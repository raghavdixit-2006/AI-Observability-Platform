"use client"

import * as React from "react"
import { Anomaly } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ChevronDown, ChevronRight, Bot, Loader2, AlertCircle } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"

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
  const [explanations, setExplanations] = React.useState<Record<string, any>>({})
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
      <div className="w-full bg-surface border border-border shadow-md">
        <div className="h-14 border-b border-border bg-muted"></div>
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-16 border-b border-border flex items-center px-6">
             <div className="h-4 w-full bg-muted rounded animate-pulse"></div>
          </div>
        ))}
      </div>
    )
  }

  if (anomalies.length === 0) {
    return (
      <div className="w-full flex items-center justify-center bg-surface border border-border p-12 shadow-md">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Anomalies Found</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto bg-background border border-border shadow-md">
      <table className="w-full text-sm text-left">
        <thead className="bg-surface text-muted-foreground uppercase font-bold border-b border-border">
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
                  className={`group border-b border-border hover:bg-muted/30 transition-colors cursor-pointer ${isExpanded ? 'bg-muted/50' : ''} ${index === anomalies.length - 1 && !isExpanded ? 'border-b-0' : ''}`}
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
                  <tr className="border-b border-border bg-surface">
                    <td colSpan={7} className="p-0">
                      <div className="p-6 m-4 bg-background border border-border">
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
                              <div className="p-3 bg-danger/10 border border-danger text-danger font-bold text-xs flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" /> {errors[anomaly.anomalyId]}
                              </div>
                            )}
                            
                            {explanations[anomaly.anomalyId] && !isExplaining[anomaly.anomalyId] && (
                              <div className="bg-muted/30 p-5 border border-border rounded-md space-y-5">
                                <div className="text-foreground text-sm font-medium leading-relaxed">
                                  {explanations[anomaly.anomalyId].summary}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                  <div>
                                    <h5 className="font-bold text-xs text-muted-foreground uppercase tracking-wider mb-2">Likely Causes</h5>
                                    <ul className="list-disc list-outside ml-4 text-sm text-foreground/90 space-y-1">
                                      {explanations[anomaly.anomalyId].likelyCauses?.map((cause: string, i: number) => (
                                        <li key={i}>{cause}</li>
                                      ))}
                                    </ul>
                                  </div>
                                  <div>
                                    <h5 className="font-bold text-xs text-muted-foreground uppercase tracking-wider mb-2">Recommended Checks</h5>
                                    <ul className="list-disc list-outside ml-4 text-sm text-foreground/90 space-y-1">
                                      {explanations[anomaly.anomalyId].recommendedChecks?.map((check: string, i: number) => (
                                        <li key={i}>{check}</li>
                                      ))}
                                    </ul>
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                  <div>
                                    <h5 className="font-bold text-xs text-muted-foreground uppercase tracking-wider mb-2">Evidence</h5>
                                    <ul className="list-disc list-outside ml-4 text-sm text-foreground/90 space-y-1">
                                      {explanations[anomaly.anomalyId].evidence?.map((item: string, i: number) => (
                                        <li key={i}>{item}</li>
                                      ))}
                                    </ul>
                                  </div>
                                  <div>
                                    <h5 className="font-bold text-xs text-muted-foreground uppercase tracking-wider mb-2">Affected Services</h5>
                                    <div className="flex flex-wrap gap-2">
                                      {explanations[anomaly.anomalyId].affectedServices?.map((service: string, i: number) => (
                                        <Badge key={i} variant="outline" className="text-xs bg-background">{service}</Badge>
                                      ))}
                                      {(!explanations[anomaly.anomalyId].affectedServices || explanations[anomaly.anomalyId].affectedServices.length === 0) && (
                                        <span className="text-sm text-muted-foreground">None identified</span>
                                      )}
                                    </div>
                                    <div className="mt-4 flex items-center gap-3">
                                      <h5 className="font-bold text-xs text-muted-foreground uppercase tracking-wider m-0">Confidence:</h5>
                                      <Badge variant={explanations[anomaly.anomalyId].confidence === 'high' ? 'default' : 'secondary'} className="text-xs capitalize">
                                        {explanations[anomaly.anomalyId].confidence}
                                      </Badge>
                                    </div>
                                  </div>
                                </div>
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
