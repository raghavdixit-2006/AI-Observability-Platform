"use client"

import * as React from "react"
import { useAuth } from "./auth-context"

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  role: string;
}

interface OrgContextType {
  organizations: Organization[];
  activeOrg: Organization | null;
  isLoadingOrgs: boolean;
  error: string | null;
  setActiveOrgId: (id: string) => void;
  refreshOrgs: () => Promise<void>;
  createOrg: (name: string, slug: string) => Promise<Organization>;
  updateOrg: (id: string, name: string, slug: string) => Promise<Organization>;
  deleteOrg: (id: string) => Promise<void>;
}

export const OrgContext = React.createContext<OrgContextType>({
  organizations: [],
  activeOrg: null,
  isLoadingOrgs: false,
  error: null,
  setActiveOrgId: () => {},
  refreshOrgs: async () => {},
  createOrg: async () => { throw new Error("Not implemented") },
  updateOrg: async () => { throw new Error("Not implemented") },
  deleteOrg: async () => { throw new Error("Not implemented") }
})

export const useOrg = () => React.useContext(OrgContext)

export function OrgProvider({ children }: { children: React.ReactNode }) {
  const { accessToken, user } = useAuth()
  const [organizations, setOrganizations] = React.useState<Organization[]>([])
  const [activeOrgId, setActiveOrgIdState] = React.useState<string | null>(null)
  const [isLoadingOrgs, setIsLoadingOrgs] = React.useState<boolean>(false)
  const [error, setError] = React.useState<string | null>(null)

  const activeOrg = React.useMemo(() => {
    return organizations.find(org => org.id === activeOrgId) || null
  }, [organizations, activeOrgId])

  const refreshOrgs = React.useCallback(async () => {
    if (!accessToken) return

    setIsLoadingOrgs(true)
    setError(null)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) throw new Error("Failed to fetch organizations")
      const raw = await res.json()
      const data = raw.data || raw
      setOrganizations(data || [])

      // Auto-select first org if none selected or if selected is not in the list
      const storedOrgId = localStorage.getItem("activeOrgId")
      if (data && data.length > 0) {
        if (storedOrgId && data.some((o: Organization) => o.id === storedOrgId)) {
          setActiveOrgIdState(storedOrgId)
        } else {
          setActiveOrgIdState(data[0].id)
          localStorage.setItem("activeOrgId", data[0].id)
        }
      } else {
        setActiveOrgIdState(null)
      }
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message)
      else setError("An unknown error occurred")
    } finally {
      setIsLoadingOrgs(false)
    }
  }, [accessToken])

  React.useEffect(() => {
    // Only fetch orgs if the user is authenticated and we have a token
    if (user && accessToken) {
      setTimeout(() => {
        refreshOrgs()
      }, 0)
    } else {
      setTimeout(() => {
        setOrganizations([])
        setActiveOrgIdState(null)
      }, 0)
    }
  }, [user, accessToken, refreshOrgs])

  const setActiveOrgId = (id: string) => {
    setActiveOrgIdState(id)
    localStorage.setItem("activeOrgId", id)
  }

  const createOrg = async (name: string, slug: string): Promise<Organization> => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
    const res = await fetch(`${baseUrl}/organizations`, {
      method: 'POST',
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`
      },
      body: JSON.stringify({ name, slug })
    })

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}))
      throw new Error(errorData.message || "Failed to create organization")
    }

    const raw = await res.json()
    const newOrg = raw.data || raw
    await refreshOrgs()
    if (newOrg && newOrg.id) {
      setActiveOrgId(newOrg.id)
    }
    return newOrg
  }

  const updateOrg = async (id: string, name: string, slug: string): Promise<Organization> => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
    const res = await fetch(`${baseUrl}/organizations/${id}`, {
      method: 'PATCH',
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${accessToken}`
      },
      body: JSON.stringify({ name, slug })
    })

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}))
      throw new Error(errorData.message || "Failed to update organization")
    }

    const raw = await res.json()
    const updatedOrg = raw.data || raw
    await refreshOrgs()
    return updatedOrg
  }

  const deleteOrg = async (id: string): Promise<void> => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
    const res = await fetch(`${baseUrl}/organizations/${id}`, {
      method: 'DELETE',
      headers: {
        "Authorization": `Bearer ${accessToken}`
      }
    })

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}))
      throw new Error(errorData.message || "Failed to delete organization")
    }

    if (activeOrgId === id) {
      localStorage.removeItem("activeOrgId")
      setActiveOrgIdState(null)
    }
    await refreshOrgs()
  }

  return (
    <OrgContext.Provider value={{ organizations, activeOrg, isLoadingOrgs, error, setActiveOrgId, refreshOrgs, createOrg, updateOrg, deleteOrg }}>
      {children}
    </OrgContext.Provider>
  )
}
