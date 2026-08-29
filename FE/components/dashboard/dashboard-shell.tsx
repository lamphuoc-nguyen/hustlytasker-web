"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { ActiveWorkspaceProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { MyInvitationsProvider } from "@/lib/hooks/use-my-invitations"
import { useRealtimeNotifications } from "@/lib/hooks/use-realtime-notifications"
import { disconnectSocket } from "@/lib/socket"
import { logout } from "@/lib/api"
import DashboardSidebar from "@/components/dashboard/dashboard-sidebar"
import DashboardNavbar from "@/components/dashboard/dashboard-navbar"
import CreateWorkspaceDialog from "@/components/dashboard/create-workspace-dialog"
import CreateProfileDialog from "@/components/dashboard/create-profile-dialog"

export default function DashboardShell({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <ActiveWorkspaceProvider>
      <MyInvitationsProvider>
        <DashboardShellContent>{children}</DashboardShellContent>
      </MyInvitationsProvider>
    </ActiveWorkspaceProvider>
  )
}

function DashboardShellContent({
  children,
}: {
  children: React.ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false)
  const [createProfileOpen, setCreateProfileOpen] = useState(false)
  const { user, loading, unauthorized } = useCurrentUser()
  const {
    profile,
    workspaces,
    workspaceId,
    workspaceRole,
    loading: workspacesLoading,
    selectWorkspace,
    addWorkspace,
    addProfile,
  } = useActiveWorkspace()
  const router = useRouter()

  useRealtimeNotifications()

  useEffect(() => {
    if (!loading && unauthorized) {
      router.replace("/login")
    }
  }, [loading, unauthorized, router])

  if (!loading && unauthorized) {
    return null
  }

  const currentUser = {
    name: user?.displayName || user?.username || "Loading...",
    email: user?.email ?? "",
    avatarUrl: user?.avatarUrl || undefined,
  }

  const navbarWorkspaces = workspaces.map((w) => ({ id: w.id, name: w.name }))
  const activeWorkspace = navbarWorkspaces.find((w) => w.id === workspaceId) ?? null

  async function handleLogout() {
    try {
      await logout()
    } finally {
      disconnectSocket()
      router.push("/login")
    }
  }

  return (
    <div className="flex min-h-dvh bg-muted/30">
      <DashboardSidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        user={currentUser}
        hasFullAccess={user ? hasFullAccess(user.role) : false}
        canManageWorkspace={canManageWorkspace(workspaceRole)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardNavbar
          sidebarCollapsed={collapsed}
          onToggleSidebar={() => setCollapsed((v) => !v)}
          workspace={activeWorkspace}
          workspaces={navbarWorkspaces}
          workspacesLoading={workspacesLoading}
          onSelectWorkspace={(w) => selectWorkspace(w.id)}
          onCreateWorkspace={() => (profile ? setCreateWorkspaceOpen(true) : setCreateProfileOpen(true))}
          user={currentUser}
          onLogout={handleLogout}
        />
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
      {profile && (
        <CreateWorkspaceDialog
          profileId={profile.id}
          open={createWorkspaceOpen}
          onOpenChange={setCreateWorkspaceOpen}
          onCreated={addWorkspace}
        />
      )}
      <CreateProfileDialog
        open={createProfileOpen}
        onOpenChange={setCreateProfileOpen}
        onCreated={(p) => {
          addProfile(p)
          setCreateWorkspaceOpen(true)
        }}
      />
    </div>
  )
}
