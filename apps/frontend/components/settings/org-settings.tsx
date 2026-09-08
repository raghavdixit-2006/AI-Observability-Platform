"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useOrg } from "@/contexts/org-context"

export function OrgSettings() {
  const { activeOrg, updateOrg } = useOrg()
  const [name, setName] = React.useState("")
  const [slug, setSlug] = React.useState("")
  const [isUpdating, setIsUpdating] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState(false)

  React.useEffect(() => {
    if (activeOrg) {
      setTimeout(() => {
        setName(activeOrg.name)
        setSlug(activeOrg.slug)
      }, 0)
    }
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

        <div className="pt-4">
          <Button 
            className="font-bold uppercase shadow-neo-sm" 
            onClick={handleUpdate}
            disabled={isUpdating || (name === activeOrg.name && slug === activeOrg.slug)}
          >
            {isUpdating ? "Updating..." : "Update Organization"}
          </Button>
        </div>
      </div>
    </div>
  )
}
