"use client"

import * as React from "react"
import { useAuth } from "./auth-context"
import { useOrg } from "./org-context"
import { Project } from "@/types"
import { useRouter, useSearchParams, usePathname } from "next/navigation"

interface ProjectContextType {
  projects: Project[];
  activeProject: Project | null;
  isLoadingProjects: boolean;
  error: string | null;
  setActiveProjectId: (id: string) => void;
  refreshProjects: () => Promise<void>;
}

export const ProjectContext = React.createContext<ProjectContextType>({
  projects: [],
  activeProject: null,
  isLoadingProjects: false,
  error: null,
  setActiveProjectId: () => {},
  refreshProjects: async () => {}
})

export const useProject = () => React.useContext(ProjectContext)

function ProjectProviderInner({ children }: { children: React.ReactNode }) {
  const { accessToken } = useAuth()
  const { activeOrg } = useOrg()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  
  const [projects, setProjects] = React.useState<Project[]>([])
  const [activeProjectIdState, setActiveProjectIdState] = React.useState<string | null>(null)
  const [isLoadingProjects, setIsLoadingProjects] = React.useState<boolean>(false)
  const [error, setError] = React.useState<string | null>(null)

  const activeProject = React.useMemo(() => {
    return projects.find(p => p.id === activeProjectIdState) || null
  }, [projects, activeProjectIdState])

  const refreshProjects = React.useCallback(async () => {
    if (!activeOrg || !accessToken) {
      setProjects([])
      return
    }

    setIsLoadingProjects(true)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/projects`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) throw new Error("Failed to fetch projects")
      const raw = await res.json()
      const data = raw.data || raw
      setProjects(data || [])
    } catch (err: any) {
      setError(err.message || "An error occurred fetching projects")
    } finally {
      setIsLoadingProjects(false)
    }
  }, [activeOrg, accessToken])

  React.useEffect(() => {
    refreshProjects()
  }, [refreshProjects])

  // Synchronize state with URL and localStorage
  React.useEffect(() => {
    if (projects.length === 0) return

    // 1. Check URL query params for projectId
    const urlProjectId = searchParams.get("projectId")
    
    // 2. Check Path for projectId (e.g. /projects/[projectId])
    let pathProjectId = null
    if (pathname && pathname.startsWith("/projects/")) {
      const parts = pathname.split("/")
      if (parts.length >= 3 && parts[2] !== "new") {
        pathProjectId = parts[2]
      }
    }

    const requestedProjectId = urlProjectId || pathProjectId

    // 3. Check localStorage
    const storedProjectId = localStorage.getItem(`activeProjectId_${activeOrg?.id}`)

    let targetProjectId = null

    if (requestedProjectId && projects.some(p => p.id === requestedProjectId)) {
      targetProjectId = requestedProjectId
    } else if (storedProjectId && projects.some(p => p.id === storedProjectId)) {
      targetProjectId = storedProjectId
    } else {
      // Auto-select first project
      targetProjectId = projects[0].id
    }

    if (targetProjectId !== activeProjectIdState) {
      setActiveProjectIdState(targetProjectId)
      if (activeOrg) {
        localStorage.setItem(`activeProjectId_${activeOrg.id}`, targetProjectId)
      }
    }
  }, [projects, searchParams, pathname, activeOrg, activeProjectIdState])

  const setActiveProjectId = React.useCallback((id: string) => {
    if (!projects.some(p => p.id === id)) return
    
    setActiveProjectIdState(id)
    if (activeOrg) {
      localStorage.setItem(`activeProjectId_${activeOrg.id}`, id)
    }
    
    // Update URL if we are on a page that uses query params for project
    if (pathname && !pathname.startsWith("/projects/")) {
      const current = new URLSearchParams(Array.from(searchParams.entries()))
      current.set("projectId", id)
      router.push(`${pathname}?${current.toString()}`)
    }
  }, [projects, activeOrg, pathname, searchParams, router])

  return (
    <ProjectContext.Provider value={{ projects, activeProject, isLoadingProjects, error, setActiveProjectId, refreshProjects }}>
      {children}
    </ProjectContext.Provider>
  )
}

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<>{children}</>}>
      <ProjectProviderInner>{children}</ProjectProviderInner>
    </React.Suspense>
  )
}
