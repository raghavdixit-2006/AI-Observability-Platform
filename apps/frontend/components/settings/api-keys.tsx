"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Plus, Trash, Loader2, ShieldAlert, RotateCw, Copy, Check } from "lucide-react"
import type { Project, ApiKey } from "@/types"

export function ApiKeys() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const [projects, setProjects] = React.useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("")
  const [keys, setKeys] = React.useState<ApiKey[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  
  const [isCreating, setIsCreating] = React.useState(false)
  const [rotatingKeyId, setRotatingKeyId] = React.useState<string | null>(null)
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [newKeyName, setNewKeyName] = React.useState("")
  const [newKeyRaw, setNewKeyRaw] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)

  // Fetch projects on mount
  React.useEffect(() => {
    let isMounted = true
    const fetchProjects = async () => {
      if (!activeOrg || !accessToken) return
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        if (!res.ok) throw new Error("Failed to load projects")
        const raw = await res.json()
        const data = raw.data || raw
        if (isMounted) {
          const projectList = Array.isArray(data) ? data : []
          setProjects(projectList)
          if (projectList.length > 0) {
            setSelectedProjectId(prev => prev || projectList[0].id)
          } else {
            setIsLoading(false)
          }
        }
      } catch (err) {
        if (isMounted && err instanceof Error) setError(err.message)
      }
    }
    
    setTimeout(() => fetchProjects(), 0)
    return () => { isMounted = false }
  }, [activeOrg, accessToken])

  // Fetch keys when project changes
  const loadKeys = React.useCallback(async () => {
    if (!activeOrg || !accessToken || !selectedProjectId) return
    setIsLoading(true)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/api-keys`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      if (!res.ok) throw new Error("Failed to load API keys")
      const raw = await res.json()
      const data = raw.data || raw
      setKeys(Array.isArray(data) ? data : [])
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [activeOrg, accessToken, selectedProjectId])

  React.useEffect(() => {
    if (selectedProjectId) {
      setTimeout(() => loadKeys(), 0)
    }
  }, [selectedProjectId, loadKeys])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg || !accessToken || !selectedProjectId) return
    
    setIsCreating(true)
    setError(null)
    setNewKeyRaw(null)
    
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/api-keys`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ name: newKeyName })
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to create API key")
      }
      
      const raw = await res.json()
      const data = raw.data || raw
      setNewKeyRaw(data.rawKey)
      setNewKeyName("")
      setShowCreateForm(false)
      loadKeys()
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsCreating(false)
    }
  }

  const handleRotate = async (apiKeyId: string) => {
    if (!activeOrg || !accessToken || !selectedProjectId) return
    if (!confirm("Rotating will immediately invalidate the current key and generate a replacement. Continue?")) return

    setRotatingKeyId(apiKeyId)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/api-keys/${apiKeyId}/rotate`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to rotate API key")
      }

      const raw = await res.json()
      const data = raw.data || raw
      setNewKeyRaw(data.rawKey)
      loadKeys()
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setRotatingKeyId(null)
    }
  }

  const handleRevoke = async (apiKeyId: string) => {
    if (!activeOrg || !accessToken || !selectedProjectId) return
    if (!confirm("Are you sure you want to revoke this API key? This action cannot be undone.")) return

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${selectedProjectId}/api-keys/${apiKeyId}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to revoke API key")
      }
      
      loadKeys()
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (!activeOrg) {
    return (
      <div className="space-y-6 animate-in fade-in">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">API Keys</h2>
          <p className="text-muted-foreground font-mono mt-2 text-sm">Please select an organization from the Organizations page.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center border-b-2 border-border pb-2">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-tight">API Keys</h2>
          <p className="text-muted-foreground font-mono mt-2 text-sm">Manage programmatic ingestion keys for your projects.</p>
        </div>
        <div className="flex gap-4 items-center w-full sm:w-auto">
          {projects.length > 0 && (
            <select 
              className="flex h-10 w-full sm:w-48 border-2 border-border bg-background px-3 py-2 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring uppercase shadow-neo-sm"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
          <Button 
            className="font-bold uppercase shadow-neo-sm whitespace-nowrap"
            onClick={() => setShowCreateForm(!showCreateForm)}
            disabled={!selectedProjectId}
            variant={showCreateForm ? "secondary" : "default"}
          >
            {showCreateForm ? "Cancel" : (
              <><Plus className="h-4 w-4 mr-2" /> Generate Key</>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-danger/10 border-2 border-danger text-danger font-bold uppercase text-sm flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" /> {error}
        </div>
      )}

      {newKeyRaw && (
        <div className="p-6 bg-surface border-2 border-accent shadow-neo animate-in slide-in-from-top-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold uppercase text-foreground">Active Raw API Key Generated</h3>
            <span className="text-xs font-mono uppercase bg-accent text-accent-foreground px-2 py-0.5 font-bold">Show Once</span>
          </div>
          <p className="text-xs font-mono text-muted-foreground">
            This key will NEVER be shown again. Store it securely in your secrets manager or environment configuration.
          </p>
          <div className="flex gap-2 items-center">
            <code className="bg-background px-4 py-3 border-2 border-border font-mono text-xs flex-1 break-all select-all font-bold">
              {newKeyRaw}
            </code>
            <Button onClick={() => copyToClipboard(newKeyRaw)} variant="outline" className="h-[46px] px-4 font-bold uppercase gap-1.5">
              {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <Button 
            className="font-bold uppercase text-xs" 
            variant="default" 
            onClick={() => setNewKeyRaw(null)}
          >
            I have secured this key
          </Button>
        </div>
      )}

      {showCreateForm && (
        <div className="bg-surface border-2 border-border p-6 shadow-neo animate-in slide-in-from-top-4">
          <h3 className="font-bold uppercase mb-4 text-sm flex items-center gap-2">
            Create New Project API Key
          </h3>
          <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="space-y-2 flex-1">
              <label className="text-xs font-bold uppercase text-muted-foreground">Key Label</label>
              <Input 
                value={newKeyName} 
                onChange={(e) => setNewKeyName(e.target.value)} 
                placeholder="e.g. Production Ingestion Ingress" 
                required
              />
            </div>
            <Button type="submit" disabled={isCreating} className="font-bold uppercase">
              {isCreating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
              {isCreating ? "Generating..." : "Generate"}
            </Button>
          </form>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="p-8 text-center bg-surface border-2 border-border shadow-neo">
          <p className="text-muted-foreground uppercase font-bold text-sm">No projects found. Create a project first to manage API keys.</p>
        </div>
      ) : !selectedProjectId ? (
        <div className="p-8 text-center bg-surface border-2 border-border shadow-neo">
          <p className="text-muted-foreground uppercase font-bold text-sm">Select a project to view its API keys.</p>
        </div>
      ) : (
        <div className="bg-surface border-2 border-border shadow-neo overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b-2 border-border bg-muted/50 uppercase font-bold text-muted-foreground">
              <tr>
                <th className="px-6 py-4">Name</th>
                <th className="px-6 py-4">Key Prefix</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4">Created</th>
                <th className="px-6 py-4">Last Used</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="font-mono text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground font-bold uppercase animate-pulse">
                    Loading keys...
                  </td>
                </tr>
              ) : keys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground font-bold uppercase">
                    No active API keys found for this project.
                  </td>
                </tr>
              ) : (
                keys.map((key, i) => (
                  <tr key={key.id} className={`border-border hover:bg-muted/30 transition-colors ${i !== keys.length - 1 ? 'border-b-2' : ''}`}>
                    <td className="px-6 py-4 font-bold text-foreground text-sm">{key.name}</td>
                    <td className="px-6 py-4">
                      <Badge variant="secondary" className="px-2 font-mono bg-background text-xs border border-border">{key.prefix}••••••••</Badge>
                    </td>
                    <td className="px-6 py-4">
                      <Badge variant={key.revokedAt ? "secondary" : "success"}>
                        {key.revokedAt ? "REVOKED" : "ACTIVE"}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">{new Date(key.createdAt).toLocaleDateString()}</td>
                    <td className="px-6 py-4 text-muted-foreground">{key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : 'Never'}</td>
                    <td className="px-6 py-4 text-right">
                      {!key.revokedAt && (
                        <div className="flex items-center justify-end gap-2">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="h-8 px-2 font-bold uppercase text-[10px]"
                            title="Rotate Key"
                            disabled={rotatingKeyId === key.id}
                            onClick={() => handleRotate(key.id)}
                          >
                            {rotatingKeyId === key.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCw className="h-3 w-3 mr-1" />}
                            Rotate
                          </Button>
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="h-8 px-2 text-danger hover:bg-danger/10 hover:text-danger border-danger/30" 
                            title="Revoke Key"
                            onClick={() => handleRevoke(key.id)}
                          >
                            <Trash className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
