"use client"

import * as React from "react"
import { Bell, Check, AlertTriangle, Info, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"

type Notification = {
  id: string
  title: string
  description: string
  type: "alert" | "info" | "error"
  time: string
  read: boolean
}

const initialNotifications: Notification[] = [
  {
    id: "n1",
    title: "High CPU Usage",
    description: "redis-cache is experiencing 98% CPU load.",
    type: "error",
    time: "2m ago",
    read: false
  },
  {
    id: "n2",
    title: "Deployment Successful",
    description: "auth-service v2.4.1 deployed.",
    type: "info",
    time: "1h ago",
    read: false
  },
  {
    id: "n3",
    title: "Latency Spike",
    description: "payment-service latency > 500ms.",
    type: "alert",
    time: "3h ago",
    read: true
  }
]

export function NotificationsDropdown() {
  const [isOpen, setIsOpen] = React.useState(false)
  const [notifications, setNotifications] = React.useState<Notification[]>(initialNotifications)
  const dropdownRef = React.useRef<HTMLDivElement>(null)

  const unreadCount = notifications.filter(n => !n.read).length

  // Click outside to close
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [isOpen])

  const markAllAsRead = () => {
    setNotifications(notifications.map(n => ({ ...n, read: true })))
  }

  const getIcon = (type: Notification["type"]) => {
    switch (type) {
      case "error": return <XCircle className="h-5 w-5 text-danger" />
      case "alert": return <AlertTriangle className="h-5 w-5 text-warning" />
      case "info": return <Info className="h-5 w-5 text-info" />
    }
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <Button 
        variant="outline" 
        size="icon" 
        className="relative shadow-neo-sm border-2"
        onClick={() => setIsOpen(!isOpen)}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-3 h-3 bg-danger border-2 border-border rounded-full animate-pulse"></span>
        )}
      </Button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface border-2 border-border shadow-neo-lg z-50 animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between p-4 border-b-2 border-border bg-background">
            <h3 className="font-bold uppercase tracking-tight">Notifications</h3>
            {unreadCount > 0 && (
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={markAllAsRead}
                className="text-xs h-6 font-bold uppercase hover:bg-muted"
              >
                <Check className="h-3 w-3 mr-1" />
                Mark all read
              </Button>
            )}
          </div>
          
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground font-mono text-sm">
                No notifications.
              </div>
            ) : (
              <div className="flex flex-col">
                {notifications.map((notif, index) => (
                  <div 
                    key={notif.id} 
                    className={`flex items-start gap-3 p-4 transition-colors hover:bg-muted/50 ${!notif.read ? "bg-muted/20" : ""} ${index !== notifications.length - 1 ? 'border-b-2 border-border' : ''}`}
                  >
                    <div className="shrink-0 mt-1">
                      {getIcon(notif.type)}
                    </div>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className={`text-sm font-bold uppercase ${!notif.read ? 'text-foreground' : 'text-muted-foreground'}`}>
                          {notif.title}
                        </p>
                        <span className="text-xs font-mono text-muted-foreground">{notif.time}</span>
                      </div>
                      <p className="text-xs font-mono text-muted-foreground line-clamp-2">
                        {notif.description}
                      </p>
                    </div>
                    {!notif.read && (
                      <div className="w-2 h-2 rounded-full bg-accent mt-2 shrink-0"></div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          
          <div className="p-2 border-t-2 border-border bg-background">
            <Button variant="outline" className="w-full font-bold uppercase text-xs h-8">
              View All History
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
