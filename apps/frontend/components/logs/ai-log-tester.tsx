"use client"

import * as React from "react"
import { Sparkles, Loader2, Play } from "lucide-react"
import { Button } from "@/components/ui/button"

interface AiResult {
  classification?: "ERROR" | "NON_ERROR"
  prediction?: "ERROR" | "NON_ERROR"
  isError?: boolean
  confidence: number
  latencyMs?: number
}

export function AiLogTester({
  orgId,
  projectId,
  accessToken,
}: {
  orgId: string
  projectId: string
  accessToken: string | null
}) {
  const [logText, setLogText] = React.useState("")
  const [result, setResult] = React.useState<AiResult | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handlePredict = async (textToTest?: string) => {
    const text = textToTest ?? logText
    if (!text.trim() || !orgId || !projectId || !accessToken) return

    setLoading(true)
    setError(null)

    try {
      const startTime = performance.now()
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(
        `${baseUrl}/organizations/${orgId}/projects/${projectId}/logs/predict`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ message: text }),
        }
      )

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Inference request failed")
      }
      const json = await res.json()
      const data = json.data || json
      const elapsed = Math.round(performance.now() - startTime)
      setResult({ ...data, latencyMs: data.latencyMs ?? elapsed })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Inference error")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-3 bg-surface border-b border-border flex flex-col gap-2 shrink-0">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-mono font-bold uppercase">
          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          AI Log Classifier Test
        </div>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-[10px] h-6 px-2 font-mono"
            onClick={() => {
              const sample = "FATAL: Connection pool exhausted after 30s timeout"
              setLogText(sample)
              handlePredict(sample)
            }}
          >
            Sample Error
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-[10px] h-6 px-2 font-mono"
            onClick={() => {
              const sample = "GET /api/v1/health 200 OK - 12ms"
              setLogText(sample)
              handlePredict(sample)
            }}
          >
            Sample Normal
          </Button>
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          className="flex-1 h-8 px-2 text-xs font-mono bg-background border border-border focus:outline-none"
          placeholder="Paste or type raw log message to classify..."
          value={logText}
          onChange={(e) => setLogText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handlePredict()}
        />
        <Button
          type="button"
          size="sm"
          className="h-8 px-3 text-xs font-mono"
          disabled={loading || !logText.trim()}
          onClick={() => handlePredict()}
        >
          {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 mr-1" />}
          Classify
        </Button>
      </div>

      {error && <span className="text-[11px] text-danger font-mono">ERROR: {error}</span>}

      {result && (() => {
        const label = result.classification || result.prediction || "UNKNOWN"
        const isErr = label === "ERROR" || result.isError === true
        return (
          <div className="flex items-center gap-3 text-xs font-mono pt-1">
            <span
              className={`px-2 py-0.5 border font-bold ${
                isErr
                  ? "bg-danger text-danger-foreground border-danger"
                  : "bg-emerald-600 text-white border-emerald-600"
              }`}
            >
              {label}
            </span>
            <span className="text-muted-foreground">
              Confidence: <strong className="text-foreground">{(result.confidence * 100).toFixed(1)}%</strong>
            </span>
            {result.latencyMs !== undefined && (
              <span className="text-muted-foreground">
                Latency: <strong className="text-foreground">{result.latencyMs}ms</strong>
              </span>
            )}
          </div>
        )
      })()}
    </div>
  )
}
