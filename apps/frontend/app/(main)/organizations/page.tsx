"use client"

import * as React from "react"
import { useOrg } from "@/contexts/org-context"
import { useRouter } from "next/navigation"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Building, Plus, CheckCircle, ArrowRight } from "lucide-react"

export default function OrganizationsPage() {
  const { organizations, activeOrg, setActiveOrgId, createOrg, isLoadingOrgs } = useOrg()
  const router = useRouter()
  const [isCreating, setIsCreating] = React.useState(false)
  const [newOrgName, setNewOrgName] = React.useState("")
  const [newOrgSlug, setNewOrgSlug] = React.useState("")
  const [createError, setCreateError] = React.useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError(null)
    if (!newOrgName || !newOrgSlug) {
      setCreateError("Name and slug are required")
      return
    }

    setIsSubmitting(true)
    try {
      await createOrg(newOrgName, newOrgSlug)
      setIsCreating(false)
      setNewOrgName("")
      setNewOrgSlug("")
    } catch (err: unknown) {
      if (err instanceof Error) {
        setCreateError(err.message)
      } else {
        setCreateError("An unknown error occurred")
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoadingOrgs) {
    return (
      <div className="space-y-8 animate-in fade-in duration-500">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Organizations</h1>
          <p className="text-muted-foreground font-mono animate-pulse">Loading organizations...</p>
        </header>
      </div>
    )
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-5xl">
      <header className="space-y-2 flex justify-between items-end border-b border-border pb-4">
        <div>
          <h1 className="text-3xl font-bold uppercase tracking-tight">Organizations</h1>
          <p className="text-muted-foreground font-mono mt-1">Select or create an organization to manage</p>
        </div>
        {!isCreating && (
          <Button onClick={() => setIsCreating(true)} className="flex items-center gap-2">
            <Plus className="h-4 w-4" /> Create New
          </Button>
        )}
      </header>

      {isCreating && (
        <Card className="border border-foreground shadow-md bg-surface mb-8">
          <CardHeader className="bg-foreground text-background">
            <CardTitle className="uppercase tracking-widest text-sm flex items-center gap-2">
              <Plus className="h-4 w-4" /> New Organization
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <form onSubmit={handleCreate} className="space-y-4 max-w-md">
              {createError && (
                <div className="p-3 bg-danger/10 text-danger border border-danger font-bold text-sm">
                  ERROR: {createError}
                </div>
              )}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase">Organization Name</label>
                <Input 
                  value={newOrgName} 
                  onChange={(e) => setNewOrgName(e.target.value)} 
                  placeholder="Acme Corp" 
                  disabled={isSubmitting}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase">Organization Slug</label>
                <Input 
                  value={newOrgSlug} 
                  onChange={(e) => setNewOrgSlug(e.target.value)} 
                  placeholder="acme-corp" 
                  disabled={isSubmitting}
                />
              </div>
              <div className="flex gap-2 pt-2">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Creating..." : "Create Organization"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setIsCreating(false)} disabled={isSubmitting}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {organizations.length === 0 ? (
          <div className="col-span-full py-12 text-center border border-dashed border-border bg-surface text-muted-foreground font-mono">
            You do not belong to any organizations.
          </div>
        ) : (
          organizations.map((org) => {
            const isActive = activeOrg?.id === org.id;
            return (
              <div 
                key={org.id}
                onClick={() => {
                  setActiveOrgId(org.id)
                  router.push(`/organizations/${org.id}/projects`)
                }}
                className={`
                  relative cursor-pointer transition-all duration-200 border p-6
                  ${isActive 
                    ? 'border-foreground shadow-md bg-foreground text-background translate-y-0' 
                    : 'border-border shadow-sm bg-surface hover:shadow-md hover:-translate-y-1 hover:border-foreground'}
                `}
              >
                {isActive && (
                  <div className="absolute top-4 right-4">
                    <CheckCircle className="h-6 w-6 text-background" />
                  </div>
                )}
                <div className="mb-4">
                  <Building className={`h-8 w-8 ${isActive ? 'text-background' : 'text-muted-foreground'}`} />
                </div>
                <h3 className="text-xl font-bold uppercase truncate pr-8">{org.name}</h3>
                <p className={`font-mono text-xs mt-2 ${isActive ? 'text-background/80' : 'text-muted-foreground'}`}>
                  Slug: {org.slug}
                </p>
                <div className="mt-6 flex items-center gap-2 text-xs font-bold uppercase">
                  {isActive ? 'Open Organization' : 'Open Organization'}
                  <ArrowRight className="h-4 w-4" />
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
