import * as React from "react"
import { cn } from "@/lib/utils"

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "danger" | "warning" | "success" | "info" | "outline"
}

function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center border border-border px-1.5 py-0.5 text-[10px] uppercase font-mono font-medium transition-colors focus:outline-none focus:ring-1 focus:ring-border",
        {
          "bg-foreground text-background": variant === "default",
          "bg-surface text-foreground": variant === "secondary",
          "bg-danger text-danger-foreground": variant === "danger",
          "bg-warning text-warning-foreground": variant === "warning",
          "bg-success text-success-foreground": variant === "success",
          "bg-info text-info-foreground": variant === "info",
          "bg-transparent text-foreground": variant === "outline",
        },
        className
      )}
      {...props}
    />
  )
}

export { Badge }
