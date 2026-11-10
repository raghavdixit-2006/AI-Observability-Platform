"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Loader2, Terminal, Send, CheckCircle2, AlertCircle } from "lucide-react"
import type { ApiKey } from "@/types"

export function IngestionSetup({ projectId }: { projectId: string }) {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const [apiKeys, setApiKeys] = React.useState<ApiKey[]>([])
  const [isLoadingKeys, setIsLoadingKeys] = React.useState(true)
  const [selectedKey, setSelectedKey] = React.useState<string>("")
  
  // Test form state
  const [level, setLevel] = React.useState("info")
  const [message, setMessage] = React.useState("Test log message")
  const [service, setService] = React.useState("test-service")
  const [attributes, setAttributes] = React.useState('{\n  "environment": "development"\n}')
  
  const [isSending, setIsSending] = React.useState(false)
  const [result, setResult] = React.useState<{success: boolean, message: string} | null>(null)

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

  React.useEffect(() => {
    let isMounted = true
    const fetchKeys = async () => {
      if (!activeOrg || !accessToken || !projectId) return
      try {
        const res = await fetch(`${apiUrl}/organizations/${activeOrg.id}/projects/${projectId}/api-keys`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        if (!res.ok) throw new Error("Failed to load API keys")
        const raw = await res.json()
        const data = raw.data || raw
        if (isMounted) {
          setApiKeys(data || [])
        }
      } catch (err) {
        console.error("Failed to fetch api keys:", err)
      } finally {
        if (isMounted) setIsLoadingKeys(false)
      }
    }
    fetchKeys()
    return () => { isMounted = false }
  }, [activeOrg, accessToken, projectId, apiUrl])

  const handleSendTestLog = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedKey) {
      setResult({ success: false, message: "Please provide an API Key first." })
      return
    }

    setIsSending(true)
    setResult(null)

    try {
      let parsedAttributes = {}
      try {
        if (attributes.trim()) {
          parsedAttributes = JSON.parse(attributes)
        }
      } catch (e) {
        throw new Error("Invalid JSON in attributes field")
      }

      const payload = {
        logs: [
          {
            level,
            message,
            service,
            attributes: parsedAttributes
          }
        ]
      }

      const res = await fetch(`${apiUrl}/ingest/logs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": selectedKey
        },
        body: JSON.stringify(payload)
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        const msg = Array.isArray(errorData.message) ? errorData.message.join(", ") : (errorData.message || "Failed to ingest log")
        throw new Error(msg)
      }

      const raw = await res.json()
      const data = raw.data || raw
      setResult({ 
        success: true, 
        message: `Accepted ${data.accepted ?? 1} log(s) into ingestion pipeline!` 
      })
    } catch (err) {
      if (err instanceof Error) {
        setResult({ success: false, message: err.message })
      } else {
        setResult({ success: false, message: "An unknown error occurred" })
      }
    } finally {
      setIsSending(false)
    }
  }

  const curlSnippet = `curl -X POST ${apiUrl}/ingest/logs \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: YOUR_API_KEY" \\
  -d '{
    "logs": [
      {
        "level": "info",
        "message": "User login successful",
        "service": "auth-api",
        "attributes": { "userId": "123" }
      }
    ]
  }'`

  const jsSnippet = `const response = await fetch("${apiUrl}/ingest/logs", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": "YOUR_API_KEY"
  },
  body: JSON.stringify({
    logs: [{
      level: "error",
      message: "Database connection failed",
      service: "db-worker",
      attributes: { retryCount: 3 }
    }]
  })
});`

  return (
    <div className="space-y-8 animate-in fade-in">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        
        {/* Left Column: Guides */}
        <div className="space-y-6">
          <div className="bg-surface border-2 border-border p-6 shadow-neo">
            <h3 className="text-xl font-bold uppercase tracking-tight mb-4 flex items-center gap-2">
              <Terminal className="h-5 w-5" /> Integration Guides
            </h3>
            <p className="text-sm font-mono text-muted-foreground mb-6">
              Send your telemetry data directly to the ingest endpoint using your Project's API key.
            </p>
            
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold uppercase text-muted-foreground mb-2">cURL Example</h4>
                <div className="bg-background border-2 border-border p-4 overflow-x-auto">
                  <pre className="text-xs font-mono text-foreground">{curlSnippet}</pre>
                </div>
              </div>
              
              <div>
                <h4 className="text-xs font-bold uppercase text-muted-foreground mb-2">Node.js / Browser Example</h4>
                <div className="bg-background border-2 border-border p-4 overflow-x-auto">
                  <pre className="text-xs font-mono text-foreground">{jsSnippet}</pre>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Test Tool */}
        <div className="space-y-6">
          <div className="bg-surface border-2 border-border p-6 shadow-neo">
            <h3 className="text-xl font-bold uppercase tracking-tight mb-4 flex items-center gap-2">
              <Send className="h-5 w-5" /> Send Test Log
            </h3>
            
            <form onSubmit={handleSendTestLog} className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">API Key</label>
                <Input 
                  value={selectedKey} 
                  onChange={(e) => setSelectedKey(e.target.value)} 
                  placeholder="Paste your raw API key here..."
                  type="password"
                  required
                />
                {apiKeys.length === 0 && !isLoadingKeys && (
                  <p className="text-[10px] text-warning font-mono mt-1">
                    No API keys found for this project. Create one in Settings.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Level</label>
                  <select 
                    className="flex h-10 w-full border-2 border-border bg-background px-3 py-2 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 uppercase"
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                  >
                    <option value="info">INFO</option>
                    <option value="warn">WARN</option>
                    <option value="error">ERROR</option>
                    <option value="debug">DEBUG</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Service</label>
                  <Input 
                    value={service} 
                    onChange={(e) => setService(e.target.value)} 
                    placeholder="e.g. frontend"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Message</label>
                <Input 
                  value={message} 
                  onChange={(e) => setMessage(e.target.value)} 
                  placeholder="What happened?"
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Attributes (JSON)</label>
                <Textarea 
                  value={attributes} 
                  onChange={(e:any) => setAttributes(e.target.value)} 
                  className="font-mono text-xs h-24 bg-background border-2 border-border p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  placeholder='{"key": "value"}'
                />
              </div>

              {result && (
                <div className={`p-3 border-2 text-sm font-bold uppercase flex items-center gap-2 ${
                  result.success 
                    ? "bg-success/10 border-success text-success" 
                    : "bg-danger/10 border-danger text-danger"
                }`}>
                  {result.success ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                  {result.message}
                </div>
              )}

              <Button type="submit" disabled={isSending} className="w-full font-bold uppercase shadow-neo-sm">
                {isSending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Sending...</> : "Send Log"}
              </Button>
            </form>
          </div>
        </div>
        
      </div>
    </div>
  )
}
