import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

export function ProfileSettings() {
  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Profile Information</h2>
        <p className="text-muted-foreground font-mono mt-2 text-sm">Update your personal details and how you appear on the platform.</p>
      </div>

      <div className="space-y-4 max-w-xl">
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Full Name</label>
          <Input defaultValue="Admin User" />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Email Address</label>
          <Input defaultValue="admin@example.com" type="email" />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Role</label>
          <Input defaultValue="System Administrator" disabled className="bg-muted text-muted-foreground" />
          <p className="text-xs text-muted-foreground font-mono">Contact your organization owner to change roles.</p>
        </div>

        <div className="pt-4">
          <Button className="font-bold uppercase shadow-neo-sm">Save Changes</Button>
        </div>
      </div>
    </div>
  )
}
