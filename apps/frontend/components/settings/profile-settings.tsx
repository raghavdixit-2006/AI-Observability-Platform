"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"

export function ProfileSettings() {
  const { user } = useAuth()
  const { activeOrg } = useOrg()

  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Profile Information</h2>
        <p className="text-muted-foreground font-mono mt-2 text-sm">Your authenticated credentials and membership details.</p>
      </div>

      <div className="space-y-4 max-w-xl">
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-muted-foreground">User ID</label>
          <Input value={user?.id || ""} disabled className="bg-muted text-muted-foreground font-mono text-xs" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-muted-foreground">Display Name</label>
          <Input defaultValue={user?.displayName || "Operator"} />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-muted-foreground">Email Address</label>
          <Input value={user?.email || ""} disabled className="bg-muted text-muted-foreground font-mono text-xs" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-muted-foreground">Active Organization Role</label>
          <Input value={activeOrg?.role || "MEMBER"} disabled className="bg-muted text-muted-foreground font-mono text-xs uppercase" />
        </div>
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase text-muted-foreground">Account Created</label>
          <Input 
            value={user?.createdAt ? new Date(user.createdAt).toLocaleString() : "Active Session"} 
            disabled 
            className="bg-muted text-muted-foreground font-mono text-xs" 
          />
        </div>

        <div className="pt-2">
          <Button className="font-bold uppercase shadow-neo-sm">Save Profile</Button>
        </div>
      </div>
    </div>
  )
}
