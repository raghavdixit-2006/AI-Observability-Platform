import * as React from "react"
import { MonitoredService } from "@/types"
import { ServiceCard } from "@/components/projects/service-card"

export function ServicesGrid({ services }: { services: MonitoredService[] }) {
  if (services.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface border-2 border-border p-12 shadow-neo">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Services Configured</p>
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {services.map(service => (
        <ServiceCard key={service.id} service={service} />
      ))}
    </div>
  )
}
