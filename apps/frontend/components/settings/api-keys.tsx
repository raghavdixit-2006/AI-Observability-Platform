"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Plus, Trash, Loader2, ShieldAlert } from "lucide-react"
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import type { ApiKey } from "@/types"

export function ApiKeys() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const { activeProject } = useProject()
  
  const [keys, setKeys] = React.useState<ApiKey[]>([])
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  
  const [isCreating, setIsCreating] = React.useState(false)
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [newKeyName, setNewKeyName] = React.useState("")
  const [newKeyRaw, setNewKeyRaw] = React.useState<string | null>(null)
  
  const [keyToRevoke, setKeyToRevoke] = React.useState<string | null>(null)
  const [isRevoking, setIsRevoking] = React.useState(false)

  // Fetch keys when project changes
  const loadKeys = React.useCallback(async () => {
    if (!activeOrg || !accessToken || !activeProject?.id) return
    setIsLoading(true)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/api-keys`, {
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
  }, [activeOrg, accessToken, activeProject?.id])

  React.useEffect(() => {
    if (activeProject?.id) {
      setTimeout(() => loadKeys(), 0)
    } else {
      setKeys([])
    }
  }, [activeProject?.id, loadKeys])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg || !accessToken || !activeProject?.id) return
    
    setIsCreating(true)
    setError(null)
    setNewKeyRaw(null)
    
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/api-keys`, {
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
      
      const json = await res.json()
      setNewKeyRaw(json.data.rawKey)
      setNewKeyName("")
      setShowCreateForm(false)
      loadKeys()
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsCreating(false)
    }
  }

  const handleRevoke = async () => {
    if (!activeOrg || !accessToken || !activeProject?.id || !keyToRevoke) return
    
    setIsRevoking(true)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${activeProject.id}/api-keys/${keyToRevoke}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to revoke API key")
      }
      
      loadKeys()
      setKeyToRevoke(null)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsRevoking(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
  }

  if (!activeOrg) {
    return (
      <div className="space-y-6 animate-in fade-in">
        <div>
          <h2 className="text-xl font-semibold tracking-tight border-b border-border pb-2">API Keys</h2>
          <p className="text-muted-foreground mt-2 text-sm">Please select an organization from the Organizations page.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center border-b border-border pb-2">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">API Keys</h2>
          <p className="text-muted-foreground mt-2 text-sm">Manage programmatic access to your projects.</p>
        </div>
        <div className="flex gap-4 items-center w-full sm:w-auto">
          <Button 
            className="font-medium shadow-sm whitespace-nowrap"
            onClick={() => setShowCreateForm(!showCreateForm)}
            disabled={!activeProject}
            variant={showCreateForm ? "secondary" : "default"}
          >
            {showCreateForm ? "Cancel" : (
              <><Plus className="h-4 w-4 mr-2" /> Generate Key</>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-danger/10 border border-danger text-danger font-medium text-sm flex items-center gap-2 rounded-md">
          <ShieldAlert className="h-4 w-4" /> {error}
        </div>
      )}

      {newKeyRaw && (
        <div className="p-6 bg-accent border border-border shadow-sm rounded-md animate-in slide-in-from-top-4">
          <h3 className="text-lg font-semibold mb-2">Save Your API Key</h3>
          <p className="text-sm mb-4 text-accent-foreground/80">
            This is the only time your full key will be displayed. Please save it securely.
          </p>
          <div className="flex gap-2 items-center">
            <code className="bg-background px-4 py-3 border border-border font-mono text-sm flex-1 break-all select-all rounded-md">
              {newKeyRaw}
            </code>
            <Button onClick={() => copyToClipboard(newKeyRaw)} variant="secondary" className="h-[46px] px-6">
              Copy
            </Button>
          </div>
          <Button 
            className="mt-4" 
            variant="outline" 
            onClick={() => setNewKeyRaw(null)}
          >
            I have saved it
          </Button>
        </div>
      )}

      {showCreateForm && (
        <div className="bg-surface border border-border p-6 shadow-sm rounded-md animate-in slide-in-from-top-4">
          <h3 className="font-semibold mb-4 text-sm flex items-center gap-2">
            Create New API Key
          </h3>
          <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="space-y-2 flex-1">
              <label className="text-xs font-medium text-muted-foreground">Key Name</label>
              <Input 
                value={newKeyName} 
                onChange={(e) => setNewKeyName(e.target.value)} 
                placeholder="e.g. Production CI/CD" 
                required
              />
            </div>
            <Button type="submit" disabled={isCreating}>
              {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
            </Button>
          </form>
        </div>
      )}

      {!activeProject ? (
        <div className="p-8 text-center bg-surface border border-border shadow-sm rounded-md">
          <p className="text-muted-foreground font-medium text-sm">Select a project to view its API keys.</p>
        </div>
      ) : (
        <div className="bg-surface border border-border shadow-sm overflow-x-auto rounded-md">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="px-6 py-4">Name</th>
                <th className="px-6 py-4">Token Prefix</th>
                <th className="px-6 py-4">Created</th>
                <th className="px-6 py-4">Last Used</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground font-medium animate-pulse">
                    Loading keys...
                  </td>
                </tr>
              ) : keys.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground font-medium">
                    No active API keys found.
                  </td>
                </tr>
              ) : (
                keys.map((key, i) => (
                  <tr key={key.id} className={`border-border hover:bg-muted/30 transition-colors ${i !== keys.length - 1 ? 'border-b' : ''}`}>
                    <td className="px-6 py-4 font-medium text-foreground text-sm">{key.name}</td>
                    <td className="px-6 py-4">
                      <Badge variant="secondary" className="px-2 font-mono bg-background text-[10px]">{key.prefix}</Badge>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">{new Date(key.createdAt).toLocaleDateString()}</td>
                    <td className="px-6 py-4 text-muted-foreground">{key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleDateString() : 'Never'}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="h-8 px-2 text-danger hover:bg-danger/10 hover:text-danger border-danger/30" 
                          title="Revoke"
                          onClick={() => setKeyToRevoke(key.id)}
                        >
                          <Trash className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!keyToRevoke} onOpenChange={(open) => !open && setKeyToRevoke(null)}>
        <DialogHeader>
          <DialogTitle>Revoke API Key</DialogTitle>
          <DialogDescription>
            Are you sure you want to revoke this API key? Any applications currently using it will immediately lose access. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setKeyToRevoke(null)} disabled={isRevoking}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleRevoke} disabled={isRevoking} className="bg-danger text-white hover:bg-danger/90">
            {isRevoking ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash className="h-4 w-4 mr-2" />}
            Revoke Key
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}
