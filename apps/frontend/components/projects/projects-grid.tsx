import * as React from "react"
import { Project } from "@/types"
import { ProjectCard } from "@/components/projects/project-card"

export function ProjectsGrid({ projects }: { projects: Project[] }) {
  if (projects.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface border-2 border-border p-12 shadow-neo">
        <div className="text-center space-y-2">
          <p className="text-xl font-bold uppercase">No Projects Configured</p>
          <p className="text-sm text-muted-foreground font-mono">Create a project to get started.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {projects.map(project => (
        <ProjectCard key={project.id} project={project} />
      ))}
    </div>
  )
}
