import * as React from "react"
import { getAlerts } from "@/lib/mock-api"
import { AlertsTable } from "@/components/alerts/alerts-table"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"

export default async function AlertsPage() {
  const alerts = await getAlerts()

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Alert Rules</h1>
          <p className="text-muted-foreground font-mono">Manage and monitor system alerting policies.</p>
        </div>
        <Button size="lg" className="font-bold uppercase shadow-neo-sm">
          <Plus className="h-5 w-5 mr-2" />
          Add Alert
        </Button>
      </header>

      <AlertsTable alerts={alerts} />
    </div>
  )
}
