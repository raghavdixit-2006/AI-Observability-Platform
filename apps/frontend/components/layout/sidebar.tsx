"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { LayoutDashboard, FileText, AlertTriangle, Flame, FolderGit2, Settings, Building, Sparkles } from "lucide-react"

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

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-56 border-r border-border bg-background hidden md:flex flex-col flex-shrink-0">
      <nav className="flex-1 flex flex-col gap-2 p-4">
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href)
          const Icon = item.icon
          
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2 text-sm font-medium transition-colors border-l-2",
                isActive 
                  ? "border-accent bg-surface text-foreground" 
                  : "border-transparent text-muted-foreground hover:text-foreground hover:bg-surface"
              )}
            >
              <Icon className="h-5 w-5" />
              {item.name}
            </Link>
          )
        })}
      </nav>
      
      <div className="p-4 border-t border-border">
        <div className="text-xs font-mono text-muted-foreground">
          <p>SYSTEM: ONLINE</p>
          <p>V 0.1.0-alpha</p>
        </div>
      </div>
    </aside>
  )
}
