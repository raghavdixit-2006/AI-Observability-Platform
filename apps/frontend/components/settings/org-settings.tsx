"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useOrg } from "@/contexts/org-context"
import { api } from "@/lib/api-client"
import { Loader2, Trash2 } from "lucide-react"

export function OrgSettings() {
  const { activeOrg, updateOrg, deleteOrg } = useOrg()
  const [name, setName] = React.useState("")
  const [slug, setSlug] = React.useState("")
  const [orgDetails, setOrgDetails] = React.useState<any>(null)
  const [isLoadingDetails, setIsLoadingDetails] = React.useState(false)
  const [isUpdating, setIsUpdating] = React.useState(false)
  const [isDeleting, setIsDeleting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState(false)

  React.useEffect(() => {
    let isMounted = true
    if (!activeOrg) return

    setName(activeOrg.name)
    setSlug(activeOrg.slug)

    const fetchDetails = async () => {
      setIsLoadingDetails(true)
      try {
        const details = await api.organizations.get(activeOrg.id)
        if (isMounted && details) {
          setOrgDetails(details)
          setName(details.name)
          setSlug(details.slug)
        }
      } catch (err) {
        console.warn("Could not fetch detailed org info:", err)
      } finally {
        if (isMounted) setIsLoadingDetails(false)
      }
    }

    fetchDetails()
    return () => { isMounted = false }
  }, [activeOrg])

  const handleUpdate = async () => {
    if (!activeOrg) return
    setError(null)
    setSuccess(false)
    setIsUpdating(true)
    
    try {
      await updateOrg(activeOrg.id, name, slug)
      setSuccess(true)
      setTimeout(() => setSuccess(false), 3000)
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError("Failed to update organization")
      }
    } finally {
      setIsUpdating(false)
    }
  }

  const handleDeleteOrg = async () => {
    if (!activeOrg) return
    if (
      !window.confirm(
        `Are you sure you want to delete organization "${activeOrg.name}"? This will permanently delete the organization and all its projects. Only organization OWNER can perform this action.`
      )
    ) {
      return
    }

    setError(null)
    setIsDeleting(true)
    try {
      await deleteOrg(activeOrg.id)
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError("Failed to delete organization")
      }
      setIsDeleting(false)
    }
  }

  if (!activeOrg) {
    return (
      <div className="space-y-6 animate-in fade-in">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Organization</h2>
          <p className="text-muted-foreground font-mono mt-2 text-sm">Please select an organization from the Organizations page.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Organization</h2>
        <p className="text-muted-foreground font-mono mt-2 text-sm">Manage organization details.</p>
      </div>

      <div className="space-y-4 max-w-xl">
        {error && (
          <div className="p-3 bg-danger/10 text-danger border-2 border-danger font-bold text-sm">
            ERROR: {error}
          </div>
        )}
        {success && (
          <div className="p-3 bg-accent text-accent-foreground border-2 border-accent font-bold text-sm">
            Organization updated successfully!
          </div>
        )}
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Organization Name</label>
          <Input 
            value={name} 
            onChange={(e) => setName(e.target.value)} 
            disabled={isUpdating}
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Organization Slug</label>
          <Input 
            value={slug} 
            onChange={(e) => setSlug(e.target.value)} 
            disabled={isUpdating}
          />
          <p className="text-xs text-muted-foreground font-mono">Must be unique, URL-friendly.</p>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-border/50 text-xs font-mono text-muted-foreground">
          <div>
            <span className="font-bold uppercase block text-[10px] text-muted-foreground">Organization ID</span>
            <code className="text-foreground">{activeOrg.id}</code>
          </div>
          <div>
            <span className="font-bold uppercase block text-[10px] text-muted-foreground">Created</span>
            <span className="text-foreground">{orgDetails?.createdAt ? new Date(orgDetails.createdAt).toLocaleDateString() : (activeOrg.createdAt ? new Date(activeOrg.createdAt).toLocaleDateString() : "—")}</span>
          </div>
        </div>

        <div className="pt-4">
          <Button 
            className="font-bold uppercase shadow-neo-sm" 
            onClick={handleUpdate}
            disabled={isUpdating || (name === activeOrg.name && slug === activeOrg.slug)}
          >
            {isUpdating ? "Updating..." : "Update Organization"}
          </Button>
        </div>

        <div className="mt-8 pt-6 border-t-2 border-danger/30 bg-danger/5 p-4 border-2 border-border shadow-neo-sm">
          <h3 className="font-bold uppercase text-danger text-sm tracking-wide">Danger Zone</h3>
          <p className="text-xs text-muted-foreground font-mono mt-1 mb-4">
            Permanently delete this organization and cascade delete all associated projects. Only the Organization <strong>OWNER</strong> can perform this action.
          </p>
          <Button 
            variant="danger" 
            className="font-bold uppercase text-white shadow-neo-sm flex items-center gap-2"
            onClick={handleDeleteOrg}
            disabled={isDeleting}
          >
            {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            {isDeleting ? "Deleting Organization..." : "Delete Organization"}
          </Button>
        </div>
      </div>
    </div>
  )
}
