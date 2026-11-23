import * as React from "react"
import { Project } from "@/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Archive, ArrowRight, CheckCircle2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useProject } from "@/contexts/project-context"
import { Settings } from "lucide-react"

export function ProjectCard({ project }: { project: Project }) {
  const router = useRouter()
  const { setActiveProjectId } = useProject()

  const getStatusIcon = () => {
    switch (project.status) {
      case "active": return <CheckCircle2 className="h-5 w-5 text-green-600" />
      case "archived": return <Archive className="h-5 w-5 text-yellow-600" />
      default: return null
    }
  }

  const getStatusVariant = () => {
    switch (project.status) {
      case "active": return "success"
      case "archived": return "warning"
      default: return "default"
    }
  }

  return (
    <div className="bg-surface border border-border p-6 shadow-md hover:translate-y-[-2px] transition-transform flex flex-col h-full">
      <div className="flex justify-between items-start mb-4">
        <div className="min-w-0 flex-1 pr-4">
          <h3 className="text-xl font-bold uppercase truncate">{project.name}</h3>
          <p className="text-xs text-muted-foreground font-mono mt-1 mb-2 truncate">/{project.slug}</p>
          <p className="text-sm text-muted-foreground font-mono line-clamp-3">{project.description || "No description provided."}</p>
        </div>
        <div className="shrink-0">
           {getStatusIcon()}
        </div>
      </div>

      <div className="mt-auto space-y-4 pt-4 border-t border-border/50">
        <div className="flex items-center justify-between">
          <Badge variant={getStatusVariant() as "success" | "warning" | "default"}>{project.status}</Badge>
          <div className="flex items-center gap-2">
            <Link href={`/projects/${project.id}`}>
              <Button variant="outline" size="icon" className="h-8 w-8 text-muted-foreground">
                <Settings className="h-4 w-4" />
              </Button>
            </Link>
            <Button 
              variant="outline" 
              size="sm" 
              className="font-bold uppercase h-8 group"
              onClick={() => {
                setActiveProjectId(project.id)
                router.push("/dashboard")
              }}
            >
              Open <ArrowRight className="h-4 w-4 ml-1 group-hover:translate-x-1 transition-transform" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
