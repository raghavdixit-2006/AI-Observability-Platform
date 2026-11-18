"use client"

import * as React from "react"
import Link from "next/link"
import { Search, Building, RefreshCw, ChevronDown, Check } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { MobileNav } from "@/components/layout/mobile-nav"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { useProject } from "@/contexts/project-context"

export function Navbar() {
  const { user, logout } = useAuth()
  const { organizations, activeOrg, setActiveOrgId } = useOrg()
  const { projects, activeProject, setActiveProjectId, isLoadingProjects } = useProject()
  
  const [showOrgMenu, setShowOrgMenu] = React.useState(false)
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = React.useState(false)
  
  const projectDropdownRef = React.useRef<HTMLDivElement>(null)
  const orgDropdownRef = React.useRef<HTMLDivElement>(null)

  // Close dropdowns on outside click
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (projectDropdownRef.current && !projectDropdownRef.current.contains(event.target as Node)) {
        setIsProjectDropdownOpen(false)
      }
      if (orgDropdownRef.current && !orgDropdownRef.current.contains(event.target as Node)) {
        setShowOrgMenu(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  return (
    <nav className="h-14 bg-background border-b flex items-center justify-between px-4 shrink-0 z-50 relative">
      <div className="flex items-center gap-3 flex-1">
        <MobileNav />
        
        {/* Organization Selector */}
        <div className="relative" ref={orgDropdownRef}>
          <button 
            type="button"
            onClick={() => setShowOrgMenu(!showOrgMenu)}
            className="flex items-center gap-1.5 font-mono text-xs font-semibold text-foreground cursor-pointer hover:bg-muted transition-colors px-2 py-1.5 rounded-md border border-border"
          >
            <Building className="h-3.5 w-3.5 text-accent" />
            <span className="uppercase truncate max-w-[120px]">
              {activeOrg?.name || "Select Org"}
            </span>
            <ChevronDown className="h-3 w-3 text-muted-foreground" />
          </button>

          {showOrgMenu && (
            <div className="absolute left-0 top-full mt-1 w-56 bg-surface border shadow-md rounded-md z-50 py-1 font-mono text-xs">
              <div className="px-3 py-1.5 text-[10px] text-muted-foreground font-semibold uppercase border-b border-border">
                Organizations
              </div>
              <div className="max-h-[240px] overflow-y-auto">
                {organizations.map((org) => {
                  const isActive = activeOrg?.id === org.id
                  return (
                    <button
                      key={org.id}
                      onClick={() => {
                        setActiveOrgId(org.id)
                        setShowOrgMenu(false)
                      }}
                      className="w-full text-left px-3 py-2 flex items-center justify-between hover:bg-muted transition-colors uppercase cursor-pointer"
                    >
                      <span className="truncate">{org.name}</span>
                      {isActive && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                    </button>
                  )
                })}
              </div>
              <div className="border-t border-border mt-1 pt-1">
                <Link 
                  href="/organizations" 
                  onClick={() => setShowOrgMenu(false)}
                  className="block px-3 py-1.5 text-[11px] font-semibold text-primary hover:bg-muted rounded-md transition-colors"
                >
                  Manage Organizations
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Project Switcher */}
        <div className="relative hidden sm:block" ref={projectDropdownRef}>
          <div 
            className="flex items-center gap-1.5 font-mono text-xs font-medium text-foreground cursor-pointer hover:bg-muted py-1.5 px-2 rounded-md border border-border transition-colors"
            onClick={() => setIsProjectDropdownOpen(!isProjectDropdownOpen)}
          >
            <span className="max-w-[140px] truncate">
              {isLoadingProjects ? "Loading..." : (activeProject?.name || "Select Project")}
            </span>
            <ChevronDown className="h-3 w-3 text-muted-foreground" />
          </div>
          
          {isProjectDropdownOpen && (
            <div className="absolute left-0 top-full mt-1 w-64 bg-surface border shadow-md rounded-md z-50 py-1 overflow-hidden">
              <div className="px-3 py-1.5 border-b border-border">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Projects</span>
              </div>
              <div className="max-h-[260px] overflow-y-auto">
                {projects.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                    No projects found
                  </div>
                ) : (
                  projects.map(project => (
                    <button
                      key={project.id}
                      className="w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-muted transition-colors cursor-pointer"
                      onClick={() => {
                        setActiveProjectId(project.id)
                        setIsProjectDropdownOpen(false)
                      }}
                    >
                      <span className="truncate font-mono">{project.name}</span>
                      {activeProject?.id === project.id && (
                        <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                      )}
                    </button>
                  ))
                )}
              </div>
              {activeOrg && (
                <div className="border-t border-border p-1">
                  <Link href={`/organizations/${activeOrg.id}/projects`} onClick={() => setIsProjectDropdownOpen(false)}>
                    <span className="block px-3 py-1.5 text-xs text-primary hover:bg-muted rounded-md transition-colors font-medium">
                      Manage Projects
                    </span>
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
        
        <div className="hidden md:flex relative max-w-md w-full ml-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input 
            className="pl-8 w-full bg-surface shadow-sm border-border h-9 text-xs" 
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
        
        <Button 
          variant="ghost" 
          size="icon" 
          className="h-8 w-8 text-muted-foreground"
          onClick={() => window.location.reload()}
          title="Refresh view"
        >
          <RefreshCw className="h-4 w-4" />
        </Button>

        <ThemeToggle />

        <div className="relative group">
          <div className="h-8 w-8 rounded-full bg-surface border flex items-center justify-center font-medium text-xs cursor-pointer hover:bg-muted transition-colors uppercase">
            {user ? (user.displayName?.[0] || user.email?.[0] || 'U') : 'U'}
          </div>
          <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-40 bg-surface border shadow-md rounded-md z-50 overflow-hidden font-mono text-xs">
            <div className="px-3 py-2 border-b border-border text-[10px] text-muted-foreground truncate">
              {user?.email || "User"}
            </div>
            <Link 
              href="/settings"
              className="block w-full text-left px-3 py-2 text-xs hover:bg-muted transition-colors"
            >
              Settings
            </Link>
            <button 
              onClick={logout}
              className="w-full text-left px-3 py-2 text-xs hover:bg-muted hover:text-danger transition-colors cursor-pointer border-t border-border text-danger"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
