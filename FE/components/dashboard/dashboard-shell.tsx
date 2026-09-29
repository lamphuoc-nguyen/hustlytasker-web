"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { usePresence } from "@/lib/hooks/use-presence"
import { ActiveWorkspaceProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { MyInvitationsProvider, useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { NotificationsProvider } from "@/lib/hooks/use-notifications"
import { ClientTreeProvider } from "@/lib/hooks/use-client-tree"
import { useRealtimeNotifications } from "@/lib/hooks/use-realtime-notifications"
import { disconnectSocket } from "@/lib/socket"
import { logout, SESSION_EXPIRED_EVENT } from "@/lib/api"
import AppShell from "@/components/shell/app-shell"
import DashboardSidebar from "@/components/dashboard/dashboard-sidebar"
import DashboardNavbar from "@/components/dashboard/dashboard-navbar"
import AccountMenu from "@/components/dashboard/account-menu"
import SettingsDialog, { type SettingsSection } from "@/components/dashboard/settings/settings-dialog"
import CreateWorkspaceDialog from "@/components/dashboard/create-workspace-dialog"
import CreateProfileDialog from "@/components/dashboard/create-profile-dialog"
import ImpersonateDialog from "@/components/dashboard/impersonate-dialog"
import ImpersonationBanner from "@/components/dashboard/impersonation-banner"
import { IDENTITY_CHANGED_KEY } from "@/lib/identity-events"
import { clearDiscussionDrafts } from "@/lib/discussion-drafts"

export default function DashboardShell({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <ActiveWorkspaceProvider>
      <MyInvitationsProvider>
        <NotificationsProvider>
          <DashboardShellContent>{children}</DashboardShellContent>
        </NotificationsProvider>
      </MyInvitationsProvider>
    </ActiveWorkspaceProvider>
  )
}

function DashboardShellContent({
  children,
}: {
  children: React.ReactNode
}) {
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false)
  const [createProfileOpen, setCreateProfileOpen] = useState(false)
  const [impersonateOpen, setImpersonateOpen] = useState(false)
  // The Settings modal's open section; null while it's shut.
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)
  const { invitations: myInvitations } = useMyInvitations()
  const { user, loading, unauthorized } = useCurrentUser()
  const { status: presenceStatus, setStatus: setPresenceStatus } = usePresence(Boolean(user))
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

  // A request anywhere in the dashboard hit a 401 that refreshing couldn't fix —
  // the session is gone (refresh token expired, revoked, or logged out elsewhere).
  useEffect(() => {
    function handleSessionExpired() {
      disconnectSocket()
      router.replace("/login")
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
  }, [router])

  // Another tab started or ended an impersonation — the shared cookies now belong to someone else.
  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === IDENTITY_CHANGED_KEY) window.location.reload()
    }
    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [])

  if (!loading && unauthorized) {
    return null
  }

  const currentUser = {
    name: user?.displayName || user?.username || "Loading...",
    email: user?.email ?? "",
    avatarUrl: user?.avatarUrl || undefined,
  }

  // System admins only, and never from inside an impersonation (the backend refuses admin-on-admin anyway).
  const canImpersonate = Boolean(user && hasFullAccess(user.role) && !user.impersonator)

  const navbarWorkspaces = workspaces.map((w) => ({ id: w.id, name: w.name }))
  const activeWorkspace = navbarWorkspaces.find((w) => w.id === workspaceId) ?? null

  async function handleLogout() {
    try {
      await logout()
    } finally {
      disconnectSocket()
      clearDiscussionDrafts()
      router.push("/login")
    }
  }

  const canManage = canManageWorkspace(workspaceRole)
  const openCreateWorkspace = () => (profile ? setCreateWorkspaceOpen(true) : setCreateProfileOpen(true))

  return (
    <ClientTreeProvider workspaceId={workspaceId} enabled={canManage}>
      <AppShell
        bottomBar
        banner={
          user?.impersonator ? (
            <ImpersonationBanner viewingAs={currentUser.name} impersonator={user.impersonator} />
          ) : undefined
        }
        sidebar={
          <DashboardSidebar
            hasFullAccess={user ? hasFullAccess(user.role) : false}
            canManageWorkspace={canManage}
            account={
              <AccountMenu
                user={currentUser}
                workspace={activeWorkspace}
                workspaces={navbarWorkspaces}
                onSelectWorkspace={(w) => selectWorkspace(w.id)}
                onCreateWorkspace={openCreateWorkspace}
                onLogout={handleLogout}
                presenceStatus={presenceStatus}
                onPresenceStatusChange={setPresenceStatus}
                canImpersonate={canImpersonate}
                onImpersonate={() => setImpersonateOpen(true)}
                onOpenSettings={() => setSettingsSection("general")}
                settingsBadge={myInvitations.length}
              />
            }
          />
        }
        navbar={
          <DashboardNavbar
            workspaceName={activeWorkspace?.name ?? null}
            workspacesLoading={workspacesLoading}
            onCreateWorkspace={openCreateWorkspace}
          />
        }
        overlays={
          <>
            <SettingsDialog
              section={settingsSection}
              onSectionChange={setSettingsSection}
              onClose={() => setSettingsSection(null)}
              access={{
                hasFullAccess: user ? hasFullAccess(user.role) : false,
                canManageWorkspace: canManage,
                isTeamAdmin: profile?.role === "OWNER" || profile?.role === "ADMIN",
              }}
            />
            {canImpersonate && <ImpersonateDialog open={impersonateOpen} onOpenChange={setImpersonateOpen} />}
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
          </>
        }
      >
        {children}
      </AppShell>
    </ClientTreeProvider>
  )
}
