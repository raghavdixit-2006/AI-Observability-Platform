"use client"

import * as React from "react"
import { ProfileSettings } from "@/components/settings/profile-settings"
import { OrgSettings } from "@/components/settings/org-settings"

import { ApiKeys } from "@/components/settings/api-keys"
import { SystemHealth } from "@/components/settings/system-health"
import { MembersSettings } from "@/components/settings/members-settings"

type Tab = "PROFILE" | "ORGANIZATION" | "MEMBERS" | "API_KEYS" | "SYSTEM_HEALTH"

export default function SettingsPage() {
  const [activeTab, setActiveTab] = React.useState<Tab>("PROFILE")

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-6xl">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold uppercase tracking-tight">Settings</h1>
        <p className="text-muted-foreground font-mono">Configure your platform experience and integrations.</p>
      </header>

      <div className="flex flex-col md:flex-row gap-8 items-start">
        {/* Navigation Sidebar */}
        <div className="w-full md:w-64 flex flex-col gap-2 shrink-0">
          <TabButton 
            active={activeTab === "PROFILE"} 
            onClick={() => setActiveTab("PROFILE")}
          >
            Profile
          </TabButton>
          <TabButton 
            active={activeTab === "ORGANIZATION"} 
            onClick={() => setActiveTab("ORGANIZATION")}
          >
            Organization
          </TabButton>
          <TabButton 
            active={activeTab === "MEMBERS"} 
            onClick={() => setActiveTab("MEMBERS")}
          >
            Members
          </TabButton>

          <TabButton 
            active={activeTab === "API_KEYS"} 
            onClick={() => setActiveTab("API_KEYS")}
          >
            API Keys
          </TabButton>
          <TabButton 
            active={activeTab === "SYSTEM_HEALTH"} 
            onClick={() => setActiveTab("SYSTEM_HEALTH")}
          >
            System Health
          </TabButton>
        </div>

        {/* Content Area */}
        <div className="flex-1 w-full min-w-0 bg-background border border-border p-6 md:p-8 shadow-md">
          {activeTab === "PROFILE" && <ProfileSettings />}
          {activeTab === "ORGANIZATION" && <OrgSettings />}
          {activeTab === "MEMBERS" && <MembersSettings />}

          {activeTab === "API_KEYS" && <ApiKeys />}
          {activeTab === "SYSTEM_HEALTH" && <SystemHealth />}
        </div>
      </div>
    </div>
  )
}

function TabButton({ active, onClick, children }: { active: boolean, onClick: () => void, children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`text-left px-4 py-3 font-bold uppercase border transition-all duration-200 ${
        active 
          ? "bg-foreground text-background border-foreground shadow-sm translate-x-1" 
          : "bg-surface border-border hover:bg-muted text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  )
}
