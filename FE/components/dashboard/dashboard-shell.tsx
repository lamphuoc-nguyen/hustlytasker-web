"use client"

import { useState } from "react"

import DashboardSidebar from "@/components/dashboard/dashboard-sidebar"
import DashboardNavbar from "@/components/dashboard/dashboard-navbar"

const currentUser = {
  name: "John Doe",
  email: "john.doe@example.com",
}

const workspaces = [
  { id: "1", name: "Your Project Name" },
  { id: "2", name: "Marketing Team" },
  { id: "3", name: "Client Projects" },
]

export default function DashboardShell({
  children,
}: {
  children: React.ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [currentWorkspace, setCurrentWorkspace] = useState(workspaces[0])

  return (
    <div className="flex min-h-dvh bg-muted/30">
      <DashboardSidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        user={currentUser}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardNavbar
          sidebarCollapsed={collapsed}
          onToggleSidebar={() => setCollapsed((v) => !v)}
          workspace={currentWorkspace}
          workspaces={workspaces}
          onSelectWorkspace={setCurrentWorkspace}
          user={currentUser}
          notificationCount={3}
        />
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  )
}
