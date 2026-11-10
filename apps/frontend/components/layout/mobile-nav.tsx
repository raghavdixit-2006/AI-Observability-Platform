"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Menu, X, LayoutDashboard, FileText, AlertTriangle, Flame, FolderGit2, ShieldAlert, Settings, Building, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const navItems = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Organizations", href: "/organizations", icon: Building },
  { name: "Projects", href: "/projects", icon: FolderGit2 },
  { name: "Logs", href: "/logs", icon: FileText },
  { name: "Incidents", href: "/incidents", icon: Flame },
  { name: "Anomalies", href: "/anomalies", icon: Sparkles },
  { name: "Alerts", href: "/alerts", icon: AlertTriangle },
  { name: "Settings", href: "/settings", icon: Settings },
]

export function MobileNav() {
  const [isOpen, setIsOpen] = React.useState(false)
  const pathname = usePathname()

  // Close drawer when route changes
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsOpen(false)
  }, [pathname])

  // Prevent body scrolling when open
  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
    }
  }, [isOpen])

  return (
    <>
      <Button 
        variant="ghost" 
        size="icon" 
        className="md:hidden mr-2"
        onClick={() => setIsOpen(true)}
        aria-label="Open navigation menu"
      >
        <Menu className="h-6 w-6" />
      </Button>

      {isOpen && (
        <div className="fixed inset-0 z-[100] md:hidden">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" 
            onClick={() => setIsOpen(false)}
          />
          
          {/* Drawer */}
          <aside className="fixed top-0 left-0 bottom-0 w-3/4 max-w-sm bg-surface border-r-2 border-border flex flex-col shadow-neo-lg animate-in slide-in-from-left duration-200">
            <div className="h-16 border-b-2 border-border flex items-center justify-between px-4">
              <div className="font-black text-2xl uppercase tracking-tighter">
                N<span className="text-accent">E</span>O
              </div>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setIsOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="h-6 w-6" />
              </Button>
            </div>
            
            <nav className="flex-1 overflow-y-auto flex flex-col gap-2 p-4">
              {navItems.map((item) => {
                const isActive = pathname.startsWith(item.href)
                const Icon = item.icon
                
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 px-3 py-4 md:py-2 text-base md:text-sm font-bold uppercase transition-colors border-2",
                      isActive 
                        ? "bg-accent text-accent-foreground border-border shadow-neo-sm" 
                        : "bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {item.name}
                  </Link>
                )
              })}
            </nav>
            
            <div className="p-4 border-t-2 border-border">
              <div className="text-xs font-mono text-muted-foreground">
                <p>SYSTEM: ONLINE</p>
                <p>V 0.1.0-alpha</p>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
