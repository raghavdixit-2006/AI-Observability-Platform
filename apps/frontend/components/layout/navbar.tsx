"use client"

import * as React from "react"
import Link from "next/link"
import { Search, Building, RefreshCw, ChevronDown, Check } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { NotificationsDropdown } from "@/components/layout/notifications-dropdown"
import { MobileNav } from "@/components/layout/mobile-nav"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"

export function Navbar() {
  const { user, logout } = useAuth()
  const { organizations, activeOrg, setActiveOrgId } = useOrg()
  const [showOrgMenu, setShowOrgMenu] = React.useState(false)

  return (
    <nav className="h-12 bg-background border-b border-border flex items-center justify-between px-4 shrink-0 z-50 relative">
      <div className="flex items-center gap-4 flex-1">
        <MobileNav />
        
        {/* Organization Selector */}
        <div className="relative">
          <button 
            type="button"
            onClick={() => setShowOrgMenu(!showOrgMenu)}
            className="flex items-center gap-1.5 font-mono text-xs font-bold text-foreground cursor-pointer hover:text-muted-foreground transition-colors px-2 py-1 bg-surface border border-border"
          >
            <Building className="h-3.5 w-3.5 text-accent" />
            <span className="uppercase truncate max-w-[140px]">
              {activeOrg?.name || "Select Org"}
            </span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {showOrgMenu && (
            <>
              <div 
                className="fixed inset-0 z-40" 
                onClick={() => setShowOrgMenu(false)} 
              />
              <div className="absolute left-0 top-full mt-1 w-56 bg-surface border-2 border-border shadow-neo z-50 py-1 font-mono text-xs">
                <div className="px-3 py-1.5 text-[10px] text-muted-foreground font-bold uppercase border-b border-border">
                  Organizations
                </div>
                {organizations.map((org) => {
                  const isActive = activeOrg?.id === org.id
                  return (
                    <button
                      key={org.id}
                      onClick={() => {
                        setActiveOrgId(org.id)
                        setShowOrgMenu(false)
                      }}
                      className="w-full text-left px-3 py-2 flex items-center justify-between hover:bg-muted font-bold transition-colors uppercase"
                    >
                      <span className="truncate">{org.name}</span>
                      {isActive && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                    </button>
                  )
                })}
                <div className="border-t border-border mt-1 pt-1">
                  <Link 
                    href="/organizations" 
                    onClick={() => setShowOrgMenu(false)}
                    className="block px-3 py-1.5 text-[10px] font-bold text-accent hover:underline uppercase"
                  >
                    + Manage Organizations
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
        
        <div className="hidden md:flex relative max-w-md w-full ml-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input 
            className="pl-8 w-full bg-surface shadow-none border-border h-8 font-mono text-xs" 
            placeholder="Search logs, incidents, telemetry..." 
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-1.5 px-3 py-1 bg-surface border border-border rounded-full text-xs font-mono">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
          </span>
          <span className="text-muted-foreground font-medium uppercase text-[10px]">Engine Online</span>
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
        <NotificationsDropdown />
        
        <div className="relative group">
          <div className="h-7 w-7 rounded-full bg-surface border border-border flex items-center justify-center font-mono text-xs font-bold cursor-pointer hover:bg-muted transition-colors uppercase">
            {user ? (user.displayName?.[0] || user.email?.[0] || 'U') : 'U'}
          </div>
          <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-36 bg-surface border-2 border-border shadow-neo z-50">
            <div className="px-3 py-2 border-b border-border text-[10px] font-mono text-muted-foreground truncate">
              {user?.email || "User"}
            </div>
            <Link 
              href="/settings"
              className="block w-full text-left px-3 py-2 text-xs font-bold uppercase hover:bg-muted transition-colors"
            >
              Settings
            </Link>
            <button 
              onClick={logout}
              className="w-full text-left px-3 py-2 text-xs font-bold uppercase hover:bg-muted hover:text-danger transition-colors cursor-pointer border-t border-border"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
