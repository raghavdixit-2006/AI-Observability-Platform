import * as React from "react"
import { cn } from "@/lib/utils"

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "danger"
  size?: "default" | "sm" | "lg" | "icon"
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center whitespace-nowrap text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border disabled:pointer-events-none disabled:opacity-50",
          "border border-border shadow-sm transition-all",
          {
            "bg-accent text-accent-foreground hover:bg-accent/90": variant === "default",
            "bg-surface text-foreground hover:bg-surface/90": variant === "secondary",
            "bg-transparent text-foreground hover:bg-surface": variant === "outline",
            "border-transparent shadow-none hover:bg-surface hover:text-foreground active:shadow-none active:translate-x-0 active:translate-y-0": variant === "ghost",
            "bg-danger text-danger-foreground hover:bg-danger/90": variant === "danger",
            "h-8 px-3 py-1": size === "default",
            "h-7 px-2": size === "sm",
            "h-9 px-4": size === "lg",
            "h-8 w-8": size === "icon",
          },
          className
        )}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button }
