"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/contexts/auth-context"

export default function LoginPage() {
  const router = useRouter()
  const { login } = useAuth()
  
  const [mode, setMode] = React.useState<"login" | "register">("login")
  const [displayName, setDisplayName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  const handleFillDemo = () => {
    setEmail("developer@example.com")
    setPassword("Password123!")
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    if (!email || !password || (mode === "register" && !displayName)) {
      setError("Please fill in all required fields.")
      return
    }

    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters long.")
      return
    }

    setIsLoading(true)

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

      if (mode === "register") {
        const regRes = await fetch(`${baseUrl}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, displayName: displayName || undefined }),
        })

        if (!regRes.ok) {
          const errorData = await regRes.json().catch(() => ({}))
          throw new Error(errorData.message || "Failed to register")
        }

        setSuccess("Account created successfully! Logging in...")
      }

      const res = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Invalid credentials")
      }

      const data = await res.json()
      const payload = data.data || data
      login(payload.accessToken, payload.refreshToken, payload.user)
      router.push("/dashboard")
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message)
      } else {
        setError("An unknown error occurred")
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-lg border border-border">
        <CardHeader className="bg-surface text-foreground border-b border-border">
          <CardTitle className="text-2xl text-center font-bold tracking-tight">
            {mode === "login" ? "SYSTEM LOGIN" : "CREATE ACCOUNT"}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            
            {error && (
              <div className="p-3 bg-danger/10 text-danger border border-danger font-medium text-sm rounded-md">
                {error}
              </div>
            )}

            {success && (
              <div className="p-3 bg-success/15 text-success border border-success font-medium text-sm rounded-md">
                {success}
              </div>
            )}

            {mode === "register" && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase text-muted-foreground">Display Name</label>
                <Input 
                  type="text" 
                  placeholder="Alex Dev" 
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase text-muted-foreground">Email</label>
              <Input 
                type="email" 
                placeholder="developer@example.com" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase text-muted-foreground">Password</label>
              <Input 
                type="password" 
                placeholder="••••••••" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>
            
            <Button 
              type="submit" 
              className="w-full mt-2 font-bold uppercase" 
              size="lg"
              disabled={isLoading}
            >
              {isLoading
                ? (mode === "login" ? "AUTHENTICATING..." : "CREATING ACCOUNT...")
                : (mode === "login" ? "AUTHENTICATE" : "REGISTER")}
            </Button>

            {mode === "login" && (
              <div className="pt-2 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full text-xs font-mono"
                  onClick={handleFillDemo}
                  disabled={isLoading}
                >
                  ⚡ Fill Demo Credentials (developer@example.com)
                </Button>
              </div>
            )}

            <div className="text-center pt-2">
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login")
                  setError(null)
                  setSuccess(null)
                }}
              >
                {mode === "login"
                  ? "Don't have an account? Register"
                  : "Already have an account? Back to Login"}
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
