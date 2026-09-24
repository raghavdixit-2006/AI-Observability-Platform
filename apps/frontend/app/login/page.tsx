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
  
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [displayName, setDisplayName] = React.useState("")
  const [isRegistering, setIsRegistering] = React.useState(false)
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    if (!email || !password || (isRegistering && !displayName)) {
      setError("Please fill in all required fields.")
      return
    }

    setIsLoading(true)

    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      
      if (isRegistering) {
        const res = await fetch(`${baseUrl}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, displayName })
        })

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}))
          throw new Error(errorData.message || "Failed to register")
        }

        setSuccess("Account created successfully! Please log in.")
        setIsRegistering(false)
      } else {
        const res = await fetch(`${baseUrl}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password })
        })

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}))
          throw new Error(errorData.message || "Invalid credentials")
        }

        const data = await res.json()
        const payload = data.data || data
        login(payload.accessToken, payload.refreshToken, payload.user)
        router.push("/dashboard")
      }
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
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="bg-surface text-foreground border-b-4 border-border">
          <CardTitle className="text-2xl text-center font-bold tracking-tight">
            {isRegistering ? "CREATE ACCOUNT" : "SYSTEM LOGIN"}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            
            {error && (
              <div className="p-3 bg-danger text-danger-foreground border border-border font-bold text-sm shadow-sm">
                ERROR: {error}
              </div>
            )}
            
            {success && (
              <div className="p-3 bg-success/20 text-success border border-success font-bold text-sm shadow-sm">
                {success}
              </div>
            )}
            
            {isRegistering && (
              <div className="space-y-2">
                <label className="text-sm font-bold uppercase">Display Name</label>
                <Input 
                  type="text" 
                  placeholder="John Doe" 
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={isLoading}
                />
              </div>
            )}
            
            <div className="space-y-2">
              <label className="text-sm font-bold uppercase">Email</label>
              <Input 
                type="email" 
                placeholder="operator@system.local" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-bold uppercase">Password</label>
              <Input 
                type="password" 
                placeholder="••••••••" 
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
              />
            </div>
            
            <Button 
              type="submit" 
              className="w-full mt-4" 
              size="lg"
              disabled={isLoading}
            >
              {isLoading ? "PROCESSING..." : (isRegistering ? "REGISTER" : "AUTHENTICATE")}
            </Button>
            
            <div className="text-center mt-4">
              <button 
                type="button" 
                onClick={() => {
                  setIsRegistering(!isRegistering)
                  setError(null)
                  setSuccess(null)
                }}
                className="text-sm font-bold uppercase text-muted-foreground hover:text-foreground hover:underline transition-colors"
              >
                {isRegistering ? "Already have an account? Log in" : "Don't have an account? Register"}
              </button>
            </div>
            
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
