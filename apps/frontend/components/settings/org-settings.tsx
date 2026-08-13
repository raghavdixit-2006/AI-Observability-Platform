import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

export function OrgSettings() {
  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Organization</h2>
        <p className="text-muted-foreground font-mono mt-2 text-sm">Manage company-wide settings and billing information.</p>
      </div>

      <div className="space-y-4 max-w-xl">
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Organization Name</label>
          <Input defaultValue="Acme Corp" />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Billing Email</label>
          <Input defaultValue="billing@acmecorp.com" type="email" />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-bold uppercase">Data Retention (Days)</label>
          <Input defaultValue="30" type="number" />
          <p className="text-xs text-muted-foreground font-mono">Number of days to keep logs and incident history.</p>
        </div>

        <div className="pt-4">
          <Button className="font-bold uppercase shadow-neo-sm">Update Organization</Button>
        </div>
      </div>
    </div>
  )
}
