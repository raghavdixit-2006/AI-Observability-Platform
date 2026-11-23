"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Settings, TerminalSquare, Activity, Trash2, Save, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { IngestionSetup } from "@/components/projects/ingestion-setup"
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { api } from "@/lib/api-client"
import type { Project } from "@/types"

type Tab = "OVERVIEW" | "INGESTION" | "SETTINGS"

export default function ProjectDetailPage() {
  const params = useParams()
  const router = useRouter()
  const projectId = params.projectId as string
  
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  
  const [project, setProject] = React.useState<Project | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<Tab>("OVERVIEW")
  const [isDeleting, setIsDeleting] = React.useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = React.useState(false)

  // Edit project state
  const [name, setName] = React.useState("")
  const [slug, setSlug] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [status, setStatus] = React.useState<"active" | "archived">("active")
  const [isUpdating, setIsUpdating] = React.useState(false)
  const [updateSuccess, setUpdateSuccess] = React.useState<string | null>(null)
  const [updateError, setUpdateError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (project) {
      setName(project.name || "")
      setSlug(project.slug || "")
      setDescription(project.description || "")
      setStatus(project.status || "active")
    }
  }, [project])

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg || !project) return
    setIsUpdating(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      const updated = await api.projects.update(activeOrg.id, project.id, {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || null,
        status,
      })
      setProject(updated)
      setUpdateSuccess("Project updated successfully.")
      setTimeout(() => setUpdateSuccess(null), 3000)
    } catch (err) {
      if (err instanceof Error) {
        setUpdateError(err.message)
      } else {
        setUpdateError("Failed to update project")
      }
    } finally {
      setIsUpdating(false)
    }
  }

  const handleDeleteProject = async () => {
    if (!activeOrg || !accessToken || !project) return
    
    setIsDeleting(true)
    setError(null)
    
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${project.id}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to delete project")
      }
      
      router.push(`/organizations/${activeOrg.id}/projects`)
    } catch (err) {
      if (err instanceof Error) setError(err.message)
      setIsDeleting(false)
      setShowDeleteDialog(false)
    }
  }

  React.useEffect(() => {
    let isMounted = true
    const fetchProject = async () => {
      if (!activeOrg || !accessToken || !projectId) return
      
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects/${projectId}`, {
          headers: { "Authorization": `Bearer ${accessToken}` }
        })
        if (!res.ok) throw new Error("Failed to load project details")
        const raw = await res.json()
        const data = raw.data || raw
        if (isMounted) setProject(data)
      } catch (err) {
        if (isMounted && err instanceof Error) setError(err.message)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchProject()
    return () => { isMounted = false }
  }, [activeOrg, accessToken, projectId])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24 animate-in fade-in">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="space-y-6 animate-in fade-in max-w-4xl">
        <Button variant="ghost" onClick={() => router.push(`/organizations/${activeOrg?.id}/projects`)} className="pl-0 hover:bg-transparent hover:underline font-medium">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Projects
        </Button>
        <div className="p-6 bg-danger/10 border border-danger text-danger font-medium rounded-md">
          {error || "Project not found"}
        </div>
      </div>
    )
  }

  const getStatusVariant = () => {
    switch (project.status) {
      case "active": return "success"
      case "archived": return "warning"
      default: return "default"
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-6xl">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => router.push(`/organizations/${activeOrg?.id}/projects`)} className="h-8 w-8 hover:bg-muted shrink-0 rounded-md">
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <h1 className="text-2xl font-semibold tracking-tight truncate">{project.name}</h1>
            <Badge variant={getStatusVariant() as any}>{project.status}</Badge>
          </div>
          <p className="text-muted-foreground text-sm ml-11">/{project.slug} • Created {new Date(project.createdAt).toLocaleDateString()}</p>
        </div>
      </div>

      <div className="flex gap-2 border-b border-border overflow-x-auto pb-[-2px]">
        <TabButton 
          active={activeTab === "OVERVIEW"} 
          onClick={() => setActiveTab("OVERVIEW")}
          icon={<Activity className="h-4 w-4" />}
        >
          Overview
        </TabButton>
        <TabButton 
          active={activeTab === "INGESTION"} 
          onClick={() => setActiveTab("INGESTION")}
          icon={<TerminalSquare className="h-4 w-4" />}
        >
          Ingestion Setup
        </TabButton>
        <TabButton 
          active={activeTab === "SETTINGS"} 
          onClick={() => setActiveTab("SETTINGS")}
          icon={<Settings className="h-4 w-4" />}
        >
          Settings
        </TabButton>
      </div>

      <div className="py-2">
        {activeTab === "OVERVIEW" && (
          <div className="bg-surface border border-border p-6 shadow-sm rounded-md space-y-6">
            <h3 className="text-lg font-semibold tracking-tight">Project Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Description</p>
                <p className="font-mono text-sm">{project.description || "No description provided."}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Project ID</p>
                <code className="bg-muted px-2 py-1 text-xs font-mono rounded-md">{project.id}</code>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Organization ID</p>
                <code className="bg-muted px-2 py-1 text-xs font-mono rounded-md">{project.organizationId}</code>
              </div>
            </div>
          </div>
        )}

        {activeTab === "INGESTION" && (
          <IngestionSetup projectId={project.id} />
        )}

        {activeTab === "SETTINGS" && (
          <div className="bg-surface border border-border shadow-sm rounded-md space-y-6">
            <div className="p-6">
              <h3 className="text-xl font-bold uppercase tracking-tight mb-4">Project Settings</h3>
              <p className="text-sm text-muted-foreground font-mono mb-6">
                Update project name, slug, description, or toggle lifecycle status.
              </p>

              {updateSuccess && (
                <div className="p-3 mb-4 bg-emerald-500/10 text-emerald-600 border border-emerald-500 font-bold text-sm flex items-center gap-2 rounded-md">
                  <CheckCircle2 className="h-4 w-4" /> {updateSuccess}
                </div>
              )}

              {updateError && (
                <div className="p-3 mb-4 bg-danger/10 text-danger border border-danger font-bold text-sm rounded-md">
                  ERROR: {updateError}
                </div>
              )}

              <form onSubmit={handleUpdateProject} className="space-y-4 max-w-xl">
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Project Name</label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Production Cluster"
                    disabled={isUpdating}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Project Slug</label>
                  <Input
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="prod-cluster"
                    disabled={isUpdating}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Description</label>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe this project's purpose..."
                    disabled={isUpdating}
                    rows={3}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase text-muted-foreground">Lifecycle Status</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer font-mono text-sm">
                      <input
                        type="radio"
                        name="status"
                        value="active"
                        checked={status === "active"}
                        onChange={() => setStatus("active")}
                        disabled={isUpdating}
                      />
                      <span>Active</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-mono text-sm">
                      <input
                        type="radio"
                        name="status"
                        value="archived"
                        checked={status === "archived"}
                        onChange={() => setStatus("archived")}
                        disabled={isUpdating}
                      />
                      <span>Archived</span>
                    </label>
                  </div>
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    disabled={isUpdating}
                    className="font-bold uppercase shadow-sm flex items-center gap-2"
                  >
                    {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {isUpdating ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </form>
            </div>
            
            <div className="p-6 border-t border-border bg-danger/5 rounded-b-md">
              <h4 className="text-lg font-semibold tracking-tight text-danger mb-2">Danger Zone</h4>
              <p className="text-sm text-muted-foreground font-mono mb-4">
                Deleting a project will permanently remove all associated logs, incidents, anomalies, and API keys. This action cannot be undone.
              </p>
              <Button 
                variant="danger" 
                className="font-medium bg-danger hover:bg-danger/90 text-white shadow-sm"
                onClick={() => setShowDeleteDialog(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete Project
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogHeader>
          <DialogTitle>Delete Project</DialogTitle>
          <DialogDescription>
            Are you absolutely sure you want to delete <strong className="text-foreground">{project.name}</strong>? 
            This action cannot be undone. All logs, incidents, and API keys will be permanently removed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowDeleteDialog(false)} disabled={isDeleting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDeleteProject} disabled={isDeleting} className="bg-danger text-white hover:bg-danger/90">
            {isDeleting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
            Delete Project
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}

function TabButton({ active, onClick, children, icon }: { active: boolean, onClick: () => void, children: React.ReactNode, icon?: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-6 py-3 font-medium border border-b-0 transition-all duration-200 translate-y-[1px] rounded-t-md ${
        active 
          ? "bg-surface text-foreground border-border shadow-sm relative z-10" 
          : "bg-background border-transparent hover:border-border/50 text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {children}
    </button>
  )
}
