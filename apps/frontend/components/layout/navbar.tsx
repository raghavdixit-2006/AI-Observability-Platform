"use client"

import * as React from "react"
import { Search, RefreshCw, ChevronDown, Check } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/layout/theme-toggle"

import { MobileNav } from "@/components/layout/mobile-nav"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"
import Link from "next/link"

export function Navbar() {
  const { user, logout } = useAuth()
  const { activeOrg } = useOrg()
  const { projects, activeProject, setActiveProjectId, isLoadingProjects } = useProject()
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = React.useState(false)
  
  const dropdownRef = React.useRef<HTMLDivElement>(null)

  // Close dropdown on outside click
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProjectDropdownOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  return (
    <nav className="h-14 bg-background border-b flex items-center justify-between px-4 shrink-0 z-50 relative">
      <div className="flex items-center gap-4 flex-1">
        <MobileNav />
        
        {/* Project Switcher */}
        <div className="relative hidden sm:block" ref={dropdownRef}>
          <div 
            className="flex items-center gap-2 font-mono text-sm font-medium text-foreground cursor-pointer hover:bg-muted py-1.5 px-3 rounded-md transition-colors"
            onClick={() => setIsProjectDropdownOpen(!isProjectDropdownOpen)}
          >
            <span className="max-w-[150px] truncate">
              {isLoadingProjects ? "Loading..." : (activeProject?.name || "Select Project")}
            </span>
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </div>
          
          {isProjectDropdownOpen && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-surface border shadow-md rounded-md z-50 py-1 overflow-hidden">
              <div className="px-3 py-2 border-b">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Projects</span>
              </div>
              <div className="max-h-[300px] overflow-y-auto">
                {projects.length === 0 ? (
                  <div className="px-3 py-4 text-sm text-muted-foreground text-center">
                    No projects found
                  </div>
                ) : (
                  projects.map(project => (
                    <button
                      key={project.id}
                      className="w-full flex items-center justify-between px-3 py-2 text-sm text-left hover:bg-muted transition-colors cursor-pointer"
                      onClick={() => {
                        setActiveProjectId(project.id)
                        setIsProjectDropdownOpen(false)
                      }}
                    >
                      <span className="truncate">{project.name}</span>
                      {activeProject?.id === project.id && (
                        <Check className="h-4 w-4 text-primary shrink-0" />
                      )}
                    </button>
                  ))
                )}
              </div>
              {activeOrg && (
                <div className="border-t p-1">
                  <Link href={`/organizations/${activeOrg.id}/projects`} onClick={() => setIsProjectDropdownOpen(false)}>
                    <span className="block px-3 py-2 text-sm text-primary hover:bg-muted rounded-md transition-colors font-medium">
                      Manage Projects
                    </span>
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
        
        <div className="hidden md:flex relative max-w-md w-full ml-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input 
            className="pl-8 w-full bg-surface shadow-sm border-border h-9 text-sm" 
            placeholder="Search logs, services, incidents..." 
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-surface border rounded-md text-xs">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
          </span>
          <span className="text-muted-foreground font-medium text-[11px]">System Normal</span>
        </div>
        
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
          <RefreshCw className="h-4 w-4" />
        </Button>

        <ThemeToggle />

        
        <div className="relative group">
          <div className="h-8 w-8 rounded-full bg-surface border flex items-center justify-center font-medium text-sm cursor-pointer hover:bg-muted transition-colors">
            {user ? (user.displayName?.[0] || user.email?.[0] || 'U') : 'U'}
          </div>
          <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-32 bg-surface border shadow-md rounded-md z-50 overflow-hidden">
            <button 
              onClick={logout}
              className="w-full text-left px-4 py-2 text-sm font-medium hover:bg-muted hover:text-danger transition-colors cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
