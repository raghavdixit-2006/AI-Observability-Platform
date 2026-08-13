"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"

export default function LoginPage() {
  const router = useRouter()
  
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!email || !password) {
      setError("Email and Password are required.")
      return
    }

    setIsLoading(true)

    // Simulate network delay
    await new Promise((resolve) => setTimeout(resolve, 1000))

    if (email === "operator@system.local" && password === "password") {
      router.push("/dashboard")
    } else {
      setError("Invalid credentials. Try operator@system.local / password")
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md shadow-neo-lg">
        <CardHeader className="bg-surface text-foreground border-b-4 border-border">
          <CardTitle className="text-2xl text-center font-bold tracking-tight">SYSTEM LOGIN</CardTitle>
        </CardHeader>
        <CardContent className="pt-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            
            {error && (
              <div className="p-3 bg-danger text-danger-foreground border-2 border-border font-bold text-sm shadow-neo-sm">
                ERROR: {error}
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
              {isLoading ? "AUTHENTICATING..." : "AUTHENTICATE"}
            </Button>
            
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
