import * as React from "react"
import { getServices } from "@/lib/mock-api"
import { ServicesGrid } from "@/components/projects/services-grid"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"

export default async function ProjectsPage() {
  const services = await getServices()

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold uppercase tracking-tight">Services Catalog</h1>
          <p className="text-muted-foreground font-mono">Monitor the health and performance of all infrastructure components.</p>
        </div>
        <Button size="lg" className="font-bold uppercase shadow-neo-sm">
          <Plus className="h-5 w-5 mr-2" />
          Add Service
        </Button>
      </header>

      <ServicesGrid services={services} />
    </div>
  )
}
