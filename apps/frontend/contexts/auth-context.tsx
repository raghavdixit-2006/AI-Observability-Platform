"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

interface User {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt?: string;
  createdAt: string;
  tokenVersion?: number;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  accessToken: string | null;
  login: (token: string, refreshToken: string, userData: User) => void;
  logout: () => Promise<void>;
  updateToken: (token: string, refreshToken: string) => void;
}

export const AuthContext = React.createContext<AuthContextType>({
  user: null,
  isLoading: true,
  accessToken: null,
  login: () => {},
  logout: async () => {},
  updateToken: () => {},
})

export const useAuth = () => React.useContext(AuthContext)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null)
  const [accessToken, setAccessToken] = React.useState<string | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const router = useRouter()

  const loadUser = React.useCallback(async (token: string, refreshToken: string) => {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/auth/me`, {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      })

      if (res.ok) {
        const raw = await res.json()
        const userData = raw.data || raw
        setUser(userData)
        setAccessToken(token)
      } else if (res.status === 401 && refreshToken) {
        // Try refresh
        const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        })
        
        if (refreshRes.ok) {
          const rawTokens = await refreshRes.json()
          const newTokens = rawTokens.data || rawTokens
          localStorage.setItem("accessToken", newTokens.accessToken)
          localStorage.setItem("refreshToken", newTokens.refreshToken)
          
          // Retry loading user with new token
          const retryRes = await fetch(`${baseUrl}/auth/me`, {
            headers: {
              "Authorization": `Bearer ${newTokens.accessToken}`
            }
          })
          if (retryRes.ok) {
            const rawRetry = await retryRes.json()
            const userData = rawRetry.data || rawRetry
            setUser(userData)
            setAccessToken(newTokens.accessToken)
          } else {
            throw new Error("Failed to load user after refresh")
          }
        } else {
          throw new Error("Failed to refresh token")
        }
      } else {
        throw new Error("Failed to load user")
      }
    } catch (error) {
      console.error("Auth error:", error)
      localStorage.removeItem("accessToken")
      localStorage.removeItem("refreshToken")
      setUser(null)
      setAccessToken(null)
    } finally {
      setIsLoading(false)
    }
  }, [])

  React.useEffect(() => {
    const token = localStorage.getItem("accessToken")
    const refreshToken = localStorage.getItem("refreshToken")
    
    if (token) {
      setTimeout(() => {
        loadUser(token, refreshToken || "")
      }, 0)
    } else {
      setTimeout(() => {
        setIsLoading(false)
      }, 0)
    }
  }, [loadUser])

  const login = (token: string, refreshToken: string, userData: User) => {
    localStorage.setItem("accessToken", token)
    localStorage.setItem("refreshToken", refreshToken)
    setAccessToken(token)
    setUser(userData)
  }

  const logout = async () => {
    const refreshToken = localStorage.getItem("refreshToken")
    const token = accessToken || localStorage.getItem("accessToken")
    
    if (refreshToken) {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
        await fetch(`${baseUrl}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ refreshToken })
        })
      } catch (error) {
        console.error("Error during logout call:", error)
      }
    }

    localStorage.removeItem("accessToken")
    localStorage.removeItem("refreshToken")
    setAccessToken(null)
    setUser(null)
    router.push("/login")
  }

  const updateToken = (token: string, refreshToken: string) => {
    localStorage.setItem("accessToken", token)
    localStorage.setItem("refreshToken", refreshToken)
    setAccessToken(token)
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, accessToken, login, logout, updateToken }}>
      {children}
    </AuthContext.Provider>
  )
}
