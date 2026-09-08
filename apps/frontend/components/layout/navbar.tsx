"use client"

import * as React from "react"
import { Search, Activity, RefreshCw, ChevronDown } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { NotificationsDropdown } from "@/components/layout/notifications-dropdown"
import { MobileNav } from "@/components/layout/mobile-nav"
import { useAuth } from "@/contexts/auth-context"

export function Navbar() {
  const { user, logout } = useAuth()
  
  return (
    <nav className="h-12 bg-background border-b border-border flex items-center justify-between px-4 shrink-0 z-50 relative">
      <div className="flex items-center gap-4 flex-1">
        <MobileNav />
        <div className="hidden sm:flex items-center gap-1 font-mono text-sm font-medium text-foreground cursor-pointer hover:text-muted-foreground transition-colors">
          <span>PROJECT</span>
          <ChevronDown className="h-4 w-4" />
        </div>
        
        <div className="hidden md:flex relative max-w-md w-full ml-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input 
            className="pl-8 w-full bg-surface shadow-none border-border h-8 font-mono text-xs" 
            placeholder="Search logs, services, incidents..." 
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-1.5 px-3 py-1 bg-surface border border-border rounded-full text-xs font-mono">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
          </span>
          <span className="text-muted-foreground font-medium uppercase text-[10px]">Live</span>
        </div>
        
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
          <RefreshCw className="h-4 w-4" />
        </Button>

        <ThemeToggle />
        <NotificationsDropdown />
        
        <div className="relative group">
          <div className="h-7 w-7 rounded-full bg-surface border border-border flex items-center justify-center font-mono text-xs font-medium cursor-pointer hover:bg-muted transition-colors uppercase">
            {user ? (user.displayName?.[0] || user.email?.[0] || 'U') : 'U'}
          </div>
          <div className="absolute right-0 top-full mt-2 hidden group-hover:block w-32 bg-surface border-2 border-border shadow-neo z-50">
            <button 
              onClick={logout}
              className="w-full text-left px-4 py-2 text-sm font-bold uppercase hover:bg-muted hover:text-danger transition-colors cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
