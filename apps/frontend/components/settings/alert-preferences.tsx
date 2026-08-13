import * as React from "react"
import { Button } from "@/components/ui/button"

export function AlertPreferences() {
  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-tight border-b-2 border-border pb-2">Alert Preferences</h2>
        <p className="text-muted-foreground font-mono mt-2 text-sm">Configure how and when you receive notifications.</p>
      </div>

      <div className="space-y-6 max-w-2xl">
        <div className="p-4 border-2 border-border bg-surface shadow-neo-sm space-y-4">
          <h3 className="font-bold uppercase text-lg border-b-2 border-border pb-2">Notification Channels</h3>
          
          <div className="space-y-3">
            <label className="flex items-center gap-3 cursor-pointer group">
              <div className="w-5 h-5 border-2 border-border bg-foreground flex items-center justify-center">
                <div className="w-2.5 h-2.5 bg-background" />
              </div>
              <span className="font-bold">Email Notifications</span>
            </label>
            <p className="text-sm text-muted-foreground font-mono pl-8">Receive alerts via admin@example.com</p>

            <label className="flex items-center gap-3 cursor-pointer group mt-4">
              <div className="w-5 h-5 border-2 border-border bg-foreground flex items-center justify-center">
                <div className="w-2.5 h-2.5 bg-background" />
              </div>
              <span className="font-bold">Slack Integration</span>
            </label>
            <p className="text-sm text-muted-foreground font-mono pl-8">Send alerts to #production-alerts</p>

            <label className="flex items-center gap-3 cursor-pointer group mt-4">
              <div className="w-5 h-5 border-2 border-border bg-background flex items-center justify-center group-hover:bg-muted transition-colors">
              </div>
              <span className="font-bold">SMS Notifications</span>
            </label>
            <p className="text-sm text-muted-foreground font-mono pl-8">Critical alerts only</p>
          </div>
        </div>

        <div className="pt-4">
          <Button className="font-bold uppercase shadow-neo-sm">Save Preferences</Button>
        </div>
      </div>
    </div>
  )
}
