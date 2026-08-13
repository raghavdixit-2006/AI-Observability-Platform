import * as React from "react"
import { Button } from "@/components/ui/button"
import { Plus, Trash, Copy } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export function ApiKeys() {
  const mockKeys = [
    { id: "key-1", name: "Production CI/CD", prefix: "pk_live_8f92...", created: "Oct 12, 2026", lastUsed: "2 hours ago" },
    { id: "key-2", name: "Staging Environment", prefix: "pk_test_3b41...", created: "Nov 01, 2026", lastUsed: "Never" },
  ]

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center border-b-2 border-border pb-2">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-tight">API Keys</h2>
          <p className="text-muted-foreground font-mono mt-2 text-sm">Manage programmatic access to your data.</p>
        </div>
        <Button className="font-bold uppercase shadow-neo-sm">
          <Plus className="h-4 w-4 mr-2" />
          Generate Key
        </Button>
      </div>

      <div className="bg-surface border-2 border-border shadow-neo overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b-2 border-border bg-muted/50 uppercase font-bold text-muted-foreground">
            <tr>
              <th className="px-6 py-4">Name</th>
              <th className="px-6 py-4">Token Prefix</th>
              <th className="px-6 py-4">Created</th>
              <th className="px-6 py-4">Last Used</th>
              <th className="px-6 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="font-mono text-xs">
            {mockKeys.map((key, i) => (
              <tr key={key.id} className={`border-border hover:bg-muted/30 transition-colors ${i !== mockKeys.length - 1 ? 'border-b-2' : ''}`}>
                <td className="px-6 py-4 font-bold text-foreground text-sm">{key.name}</td>
                <td className="px-6 py-4">
                  <Badge variant="secondary" className="px-2 font-mono bg-background">{key.prefix}</Badge>
                </td>
                <td className="px-6 py-4 text-muted-foreground">{key.created}</td>
                <td className="px-6 py-4 text-muted-foreground">{key.lastUsed}</td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button variant="outline" size="sm" className="h-8 px-2" title="Copy">
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="sm" className="h-8 px-2 text-red-500 hover:bg-red-500/10 hover:text-red-600 border-red-500/30" title="Revoke">
                      <Trash className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
