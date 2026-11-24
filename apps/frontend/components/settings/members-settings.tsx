"use client"

import * as React from "react"
import { useAuth } from "@/contexts/auth-context"
import { useOrg } from "@/contexts/org-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Trash2, UserPlus, ShieldAlert, Loader2 } from "lucide-react"
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"

interface Member {
  id: string;
  userId: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
  createdAt: string;
}

export function MembersSettings() {
  const { accessToken, user } = useAuth()
  const { activeOrg } = useOrg()
  const [members, setMembers] = React.useState<Member[]>([])
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  const [newUserId, setNewUserId] = React.useState("")
  const [newRole, setNewRole] = React.useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER")
  const [isAdding, setIsAdding] = React.useState(false)

  const [memberToRemove, setMemberToRemove] = React.useState<string | null>(null)
  const [isRemoving, setIsRemoving] = React.useState(false)

  const loadMembers = React.useCallback(async () => {
    if (!activeOrg || !accessToken) return
    setIsLoading(true)
    setError(null)
    
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/members`, {
        headers: { "Authorization": `Bearer ${accessToken}` }
      })
      if (!res.ok) throw new Error("Failed to load members")
      const raw = await res.json()
      const data = raw.data || raw
      setMembers(Array.isArray(data) ? data : [])
    } catch (err: unknown) {
      if (err instanceof Error) setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [activeOrg, accessToken])

  React.useEffect(() => {
    setTimeout(() => {
      loadMembers()
    }, 0)
  }, [loadMembers])

  const showMessage = (msg: string, isError = false) => {
    if (isError) {
      setError(msg)
      setTimeout(() => setError(null), 5000)
    } else {
      setSuccess(msg)
      setTimeout(() => setSuccess(null), 3000)
    }
  }

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeOrg || !accessToken) return
    
    setIsAdding(true)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/members`, {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ userId: newUserId, role: newRole })
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to add member")
      }
      
      showMessage("Member added successfully")
      setNewUserId("")
      setNewRole("MEMBER")
      loadMembers()
    } catch (err: unknown) {
      if (err instanceof Error) showMessage(err.message, true)
    } finally {
      setIsAdding(false)
    }
  }

  const handleChangeRole = async (targetUserId: string, role: string) => {
    if (!activeOrg || !accessToken) return
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/members/${targetUserId}`, {
        method: "PATCH",
        headers: { 
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ role })
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to update role")
      }
      
      showMessage("Role updated successfully")
      loadMembers()
    } catch (err: unknown) {
      if (err instanceof Error) showMessage(err.message, true)
    }
  }

  const handleRemoveMember = async () => {
    if (!activeOrg || !accessToken || !memberToRemove) return
    
    setIsRemoving(true)
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"
      const res = await fetch(`${baseUrl}/organizations/${activeOrg.id}/members/${memberToRemove}`, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${accessToken}` }
      })

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}))
        throw new Error(errorData.message || "Failed to remove member")
      }
      
      showMessage("Member removed successfully")
      loadMembers()
      setMemberToRemove(null)
    } catch (err: unknown) {
      if (err instanceof Error) showMessage(err.message, true)
    } finally {
      setIsRemoving(false)
    }
  }

  if (!activeOrg) {
    return (
      <div className="space-y-6 animate-in fade-in">
        <div>
          <h2 className="text-xl font-semibold tracking-tight border-b border-border pb-2">Members</h2>
          <p className="text-muted-foreground mt-2 text-sm">Please select an organization from the Organizations page.</p>
        </div>
      </div>
    )
  }

  // Find the current user's membership to determine permissions
  // user object from context usually has `id`
  const currentUserMember = members.find(m => m.userId === user?.id)
  const isManager = currentUserMember?.role === "OWNER" || currentUserMember?.role === "ADMIN"

  return (
    <div className="space-y-8 animate-in fade-in">
      <div>
        <h2 className="text-xl font-semibold tracking-tight border-b border-border pb-2">Organization Members</h2>
        <p className="text-muted-foreground mt-2 text-sm">Manage who has access to {activeOrg.name}.</p>
      </div>

      {error && (
        <div className="p-3 bg-danger/10 text-danger border border-danger font-medium text-sm flex items-center gap-2 rounded-md">
          <ShieldAlert className="h-4 w-4" /> {error}
        </div>
      )}
      {success && (
        <div className="p-3 bg-accent/10 text-accent border border-accent/20 font-medium text-sm rounded-md">
          {success}
        </div>
      )}

      {/* Add Member Form - Only visible to managers */}
      {isManager && (
        <div className="p-6 border border-border bg-surface shadow-sm rounded-md max-w-2xl">
          <h3 className="font-semibold mb-4 text-sm flex items-center gap-2">
            <UserPlus className="h-4 w-4" /> Add New Member
          </h3>
          <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="space-y-2 flex-1">
              <label className="text-xs font-medium">User ID (UUID)</label>
              <Input 
                value={newUserId} 
                onChange={(e) => setNewUserId(e.target.value)} 
                placeholder="00000000-0000-0000-0000-000000000000" 
                required
              />
            </div>
            <div className="space-y-2 w-full sm:w-48">
              <label className="text-xs font-medium">Role</label>
              <select 
                className="flex h-10 w-full border border-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 uppercase font-mono rounded-md"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as "ADMIN" | "MEMBER" | "VIEWER")}
              >
                <option value="MEMBER">Member</option>
                <option value="VIEWER">Viewer</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
            <Button type="submit" disabled={isAdding}>
              {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
            </Button>
          </form>
        </div>
      )}

      <div className="border border-border bg-surface overflow-x-auto shadow-sm rounded-md">
        <table className="w-full text-left text-sm font-mono">
          <thead className="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
            <tr>
              <th className="p-4">User ID</th>
              <th className="p-4">Role</th>
              <th className="p-4">Joined</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-muted-foreground font-medium animate-pulse">
                  Loading members...
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-8 text-center text-muted-foreground font-medium">
                  No members found.
                </td>
              </tr>
            ) : (
              members.map((member) => {
                const isSelf = member.userId === user?.id;
                return (
                  <tr key={member.userId} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="p-4 flex items-center gap-2">
                      <span className="truncate max-w-[150px] sm:max-w-xs">{member.userId}</span>
                      {isSelf && <span className="text-[10px] bg-accent/10 border border-accent/20 text-accent px-2 py-0.5 font-semibold uppercase rounded-full">You</span>}
                    </td>
                    <td className="p-4 font-medium">
                      {isManager && !isSelf && member.role !== 'OWNER' ? (
                        <select 
                          className="bg-transparent border-b border-transparent hover:border-border focus:border-accent outline-none cursor-pointer py-1"
                          value={member.role}
                          onChange={(e) => handleChangeRole(member.userId, e.target.value)}
                        >
                          <option value="ADMIN">Admin</option>
                          <option value="MEMBER">Member</option>
                          <option value="VIEWER">Viewer</option>
                        </select>
                      ) : (
                        <span className={`
                          ${member.role === 'OWNER' ? 'text-primary' : ''}
                          ${member.role === 'ADMIN' ? 'text-accent' : ''}
                        `}>
                          {member.role}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-muted-foreground">
                      {new Date(member.createdAt).toLocaleDateString()}
                    </td>
                    <td className="p-4 text-right">
                      {isManager && !isSelf && member.role !== 'OWNER' && (
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="text-danger hover:text-danger hover:bg-danger/10"
                          onClick={() => setMemberToRemove(member.userId)}
                          title="Remove Member"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      
      <Dialog open={!!memberToRemove} onOpenChange={(open) => !open && setMemberToRemove(null)}>
        <DialogHeader>
          <DialogTitle>Remove Member</DialogTitle>
          <DialogDescription>
            Are you sure you want to remove this member from the organization? They will lose access to all projects immediately.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setMemberToRemove(null)} disabled={isRemoving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleRemoveMember} disabled={isRemoving} className="bg-danger text-white hover:bg-danger/90">
            {isRemoving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
            Remove
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}
