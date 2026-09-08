"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { ProjectsGrid } from "@/components/projects/projects-grid"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Plus, Loader2, Key, Copy, Check } from "lucide-react"
import type { Project } from "@/types"

export default function ProjectsPage() {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const [projects, setProjects] = React.useState<Project[]>([])
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  
  const [showCreateForm, setShowCreateForm] = React.useState(false)
  const [isCreating, setIsCreating] = React.useState(false)
  const [newName, setNewName] = React.useState("")
  const [newSlug, setNewSlug] = React.useState("")
  const [newDescription, setNewDescription] = React.useState("")
  
  const [newApiKey, setNewApiKey] = React.useState<string | null>(null)
  const [newProjectName, setNewProjectName] = React.useState<string | null>(null)
  const [isCopied, setIsCopied] = React.useState(false)

  const loadProjects = React.useCallback(async () => {
    if (!activeOrg || !accessToken) {
      setIsLoading(false)
      return
    }
    
    setIsLoading(true)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      if (!res.ok) throw new Error("Failed to load projects")
      const raw = await res.json()
      setProjects(raw.data || raw)
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [activeOrg, accessToken])

  React.useEffect(() => {
    setTimeout(() => loadProjects(), 0)
  }, [loadProjects])

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg || !accessToken) return
    
    setIsCreating(true)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: newName,
          slug: newSlug,
          description: newDescription || undefined
        })
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to create project")
      }
      
      const rawProject = await res.json()
      const projectData = rawProject.data || rawProject
      
      // Auto-create an API key
      const keyRes = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${projectData.id}/api-keys`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ name: "Default Key" })
      })
      
      if (keyRes.ok) {
        const rawKeyData = await keyRes.json()
        const keyData = rawKeyData.data || rawKeyData
        setNewApiKey(keyData.rawKey)
        setNewProjectName(projectData.name)
      }
      
      setNewName("")
      setNewSlug("")
      setNewDescription("")
      setShowCreateForm(false)
      loadProjects()
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsCreating(false)
    }
  }

  // Auto-generate slug from name
  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setNewName(val)
    if (!newSlug || newSlug === newName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")) {
      setNewSlug(val.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""))
    }
  }

  if (!activeOrg) {
    return (
      <div className="space-y-8 animate-in fade-in duration-500">
        <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="space-y-2">
            <h1 className="text-3xl font-bold uppercase tracking-tight">Projects Catalog</h1>
            <p className="text-muted-foreground font-mono">Select an organization to view its projects.</p>
          </div>
        </header>
      </div>
    )
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Projects Catalog</h1>
          <p className="text-muted-foreground font-mono">Manage projects within {activeOrg.name}.</p>
        </div>
        <Button 
          size="lg" 
          className="font-bold uppercase shadow-neo-sm"
          onClick={() => setShowCreateForm(!showCreateForm)}
          variant={showCreateForm ? "secondary" : "default"}
        >
          {showCreateForm ? "Cancel" : (
            <>
              <Plus className="h-5 w-5 mr-2" />
              Add Project
            </>
          )}
        </Button>
      </header>

      {error && (
        <div className="p-4 bg-danger/10 border-2 border-danger text-danger font-bold uppercase text-sm flex items-center">
          {error}
        </div>
      )}

      {showCreateForm && (
        <div className="bg-surface border-2 border-border p-6 shadow-neo animate-in slide-in-from-top-4">
          <h2 className="text-xl font-bold uppercase tracking-tight mb-4">Create New Project</h2>
          <form onSubmit={handleCreateProject} className="space-y-4 max-w-2xl">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Name</label>
                <Input 
                  value={newName} 
                  onChange={handleNameChange} 
                  placeholder="e.g. Authentication Service" 
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Slug</label>
                <Input 
                  value={newSlug} 
                  onChange={(e) => setNewSlug(e.target.value)} 
                  placeholder="e.g. auth-service" 
                  required
                  className="font-mono text-sm lowercase"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-muted-foreground">Description (Optional)</label>
              <Input 
                value={newDescription} 
                onChange={(e) => setNewDescription(e.target.value)} 
                placeholder="Briefly describe what this project does..." 
              />
            </div>
            <Button type="submit" disabled={isCreating} className="w-full md:w-auto font-bold uppercase">
              {isCreating ? (
                <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating...</>
              ) : "Create Project"}
            </Button>
          </form>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <ProjectsGrid projects={projects} />
      )}

      {newApiKey && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border-2 border-border shadow-neo w-full max-w-lg p-6 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xl font-bold uppercase flex items-center gap-2">
                <Key className="h-5 w-5 text-accent" /> API Key Created
              </h2>
              <p className="text-sm text-muted-foreground">
                Project <strong className="text-foreground">{newProjectName}</strong> has been created. Here is your initial API key. 
                <strong className="text-danger ml-1 block mt-2">Copy it now, you will not be able to see it again!</strong>
              </p>
            </div>
            
            <div className="flex items-center gap-2">
              <code className="flex-1 bg-muted px-4 py-3 font-mono text-sm border-2 border-border break-all">
                {newApiKey}
              </code>
              <Button 
                size="icon" 
                variant="outline" 
                className="h-12 w-12 shrink-0 border-2"
                onClick={() => {
                  navigator.clipboard.writeText(newApiKey)
                  setIsCopied(true)
                  setTimeout(() => setIsCopied(false), 2000)
                }}
              >
                {isCopied ? <Check className="h-5 w-5 text-success" /> : <Copy className="h-5 w-5" />}
              </Button>
            </div>
            
            <Button 
              className="w-full font-bold uppercase" 
              onClick={() => {
                setNewApiKey(null)
                setNewProjectName(null)
              }}
            >
              I have copied my key
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
