"use client"

import * as React from "react"
import { Sparkles, Play, Loader2, ArrowRight, CheckCircle2, XCircle, Terminal, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"

interface PredictResponse {
  classification: "ERROR" | "NON_ERROR"
  isError: boolean
  confidence: number
  latencyMs: number
}

const PRESET_LOGS = [
  {
    label: "DB Host Refused",
    type: "ERROR",
    message: "Database host refused the connection",
  },
  {
    label: "PG Pool Exhausted",
    type: "ERROR",
    message: "Unable to acquire a connection from the PostgreSQL pool",
  },
  {
    label: "Upstream Socket Closed",
    type: "ERROR",
    message: "The upstream socket closed unexpectedly",
  },
  {
    label: "User Auth Success",
    type: "NON_ERROR",
    message: "User authentication completed successfully",
  },
  {
    label: "Redis Connected",
    type: "NON_ERROR",
    message: "Redis connection established",
  },
  {
    label: "Crash Recovery Done",
    type: "NON_ERROR",
    message: "Crash recovery completed successfully",
  },
]

export default function DemoPage() {
  const [logMessage, setLogMessage] = React.useState(PRESET_LOGS[0].message)
  const [isLoading, setIsLoading] = React.useState(false)
  const [result, setResult] = React.useState<PredictResponse | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const handleClassify = async (overrideMsg?: string) => {
    const text = (overrideMsg ?? logMessage).trim()
    if (!text) return

    setIsLoading(true)
    setError(null)

    try {
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Prediction request failed")
      }

      setResult(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Inference error")
      setResult(null)
    } finally {
      setIsLoading(false)
    }
  }

  // Run initial prediction on mount with first sample
  React.useEffect(() => {
    handleClassify(PRESET_LOGS[0].message)
  }, [])

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header Bar */}
      <header className="border-b-4 border-border bg-surface px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-accent text-accent-foreground border-2 border-border shadow-neo-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-mono uppercase tracking-tight">
              AI Log Classifier // Live Demo
            </h1>
            <p className="text-xs text-muted-foreground font-mono">
              FastAPI + scikit-learn TF-IDF model serving on :8000
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/logs">
            <Button variant="outline" size="sm" className="font-mono text-xs">
              Go to /logs <ArrowRight className="ml-1 h-3 w-3" />
            </Button>
          </Link>
          <Link href="/dashboard">
            <Button size="sm" className="font-mono text-xs">
              Dashboard
            </Button>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-6 space-y-6">
        {/* Preset Sample Quick Chips */}
        <div className="space-y-2">
          <label className="text-xs font-mono font-bold uppercase text-muted-foreground">
            ⚡ Quick Test Samples (from Training Dataset)
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESET_LOGS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setLogMessage(sample.message)
                  handleClassify(sample.message)
                }}
                className={`px-2.5 py-1 text-xs font-mono font-bold border-2 border-border shadow-neo-sm transition-all hover:translate-x-0.5 hover:translate-y-0.5 active:translate-x-1 active:translate-y-1 ${
                  sample.type === "ERROR"
                    ? "bg-danger/10 hover:bg-danger/20 text-danger"
                    : "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Input & Output Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Input Card */}
          <Card className="shadow-neo-lg flex flex-col justify-between">
            <CardHeader className="bg-surface border-b-2 border-border pb-3">
              <CardTitle className="text-sm font-mono font-bold uppercase flex items-center gap-2">
                <Terminal className="h-4 w-4" />
                Input Raw Log String
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 flex-1 flex flex-col">
              <Textarea
                className="flex-1 min-h-[140px] font-mono text-xs bg-background border-2 border-border p-3 focus-visible:ring-2 focus-visible:ring-foreground"
                placeholder="Enter or paste any raw application log message..."
                value={logMessage}
                onChange={(e) => setLogMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    handleClassify()
                  }
                }}
              />
              <div className="flex items-center justify-between pt-2">
                <span className="text-[10px] font-mono text-muted-foreground">
                  Press Ctrl+Enter or click Classify
                </span>
                <Button
                  type="button"
                  size="default"
                  className="font-mono font-bold text-xs"
                  disabled={isLoading || !logMessage.trim()}
                  onClick={() => handleClassify()}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Classifying...
                    </>
                  ) : (
                    <>
                      <Play className="mr-2 h-4 w-4" /> Classify Log
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Output Card */}
          <Card className="shadow-neo-lg flex flex-col justify-between">
            <CardHeader className="bg-surface border-b-2 border-border pb-3">
              <CardTitle className="text-sm font-mono font-bold uppercase flex items-center justify-between">
                <span>Model Output</span>
                {result && (
                  <Badge variant={result.isError ? "danger" : "success"} className="text-xs px-2 py-0.5">
                    {result.classification}
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4 flex-1 flex flex-col justify-between">
              {error && (
                <div className="p-3 bg-danger/10 border-2 border-danger text-danger text-xs font-mono font-bold">
                  ERROR: {error}
                </div>
              )}

              {isLoading && (
                <div className="flex-1 flex flex-col items-center justify-center p-8 space-y-2 text-muted-foreground font-mono text-xs">
                  <Loader2 className="h-6 w-6 animate-spin text-foreground" />
                  <span>Running TF-IDF pipeline inference...</span>
                </div>
              )}

              {!isLoading && result && (
                <div className="space-y-4">
                  {/* Big Banner Result */}
                  <div
                    className={`p-4 border-2 border-border shadow-neo-sm flex items-center gap-4 ${
                      result.isError
                        ? "bg-danger/15 text-danger border-danger"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-600"
                    }`}
                  >
                    {result.isError ? (
                      <XCircle className="h-8 w-8 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-8 w-8 shrink-0" />
                    )}
                    <div>
                      <div className="text-2xl font-mono font-extrabold tracking-wider">
                        {result.classification}
                      </div>
                      <div className="text-xs font-mono opacity-80">
                        {result.isError ? "Detected as an ERROR log" : "Detected as normal NON_ERROR operation"}
                      </div>
                    </div>
                  </div>

                  {/* Metrics */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-surface border-2 border-border shadow-neo-sm">
                      <div className="text-[10px] font-mono uppercase text-muted-foreground">
                        Model Confidence
                      </div>
                      <div className="text-xl font-mono font-bold">
                        {(result.confidence * 100).toFixed(2)}%
                      </div>
                      <div className="w-full bg-background border border-border h-2 mt-1.5 overflow-hidden">
                        <div
                          className={`h-full ${result.isError ? "bg-danger" : "bg-emerald-500"}`}
                          style={{ width: `${Math.min(100, result.confidence * 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="p-3 bg-surface border-2 border-border shadow-neo-sm">
                      <div className="text-[10px] font-mono uppercase text-muted-foreground">
                        Inference Latency
                      </div>
                      <div className="text-xl font-mono font-bold text-accent-foreground">
                        {result.latencyMs} ms
                      </div>
                      <div className="text-[10px] font-mono text-muted-foreground mt-1">
                        TF-IDF Vectorizer + Model
                      </div>
                    </div>
                  </div>

                  {/* Raw JSON */}
                  <div className="p-3 bg-background border-2 border-border font-mono text-[11px]">
                    <div className="text-[10px] text-muted-foreground uppercase mb-1">
                      Raw Response
                    </div>
                    <pre className="overflow-x-auto text-muted-foreground">
                      {JSON.stringify(result, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              {!isLoading && !result && !error && (
                <div className="flex-1 flex items-center justify-center p-8 text-xs font-mono text-muted-foreground">
                  Select a sample or enter a log above and click Classify.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}
