"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useWelcome } from "@/lib/hooks/use-welcome"
import { useTimeZoneSync } from "@/lib/hooks/use-time-zone-sync"
import { usePresence } from "@/lib/hooks/use-presence"
import { ActiveWorkspaceProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { MyInvitationsProvider } from "@/lib/hooks/use-my-invitations"
import { NotificationsProvider } from "@/lib/hooks/use-notifications"
import { ClientTreeProvider } from "@/lib/hooks/use-client-tree"
import { useRealtimeNotifications } from "@/lib/hooks/use-realtime-notifications"
import { disconnectSocket } from "@/lib/socket"
import { logout, SESSION_EXPIRED_EVENT } from "@/lib/api"
import AppShell from "@/components/shell/app-shell"
import DashboardSidebar from "@/components/dashboard/dashboard-sidebar"
import DashboardNavbar from "@/components/dashboard/dashboard-navbar"
import AccountMenu, { useMenuPages } from "@/components/dashboard/account-menu"
import CreateWorkspaceDialog from "@/components/dashboard/create-workspace-dialog"
import CreateProfileDialog from "@/components/dashboard/create-profile-dialog"
import ImpersonateDialog from "@/components/dashboard/impersonate-dialog"
import WelcomeDialog from "@/components/dashboard/welcome-dialog"
import ImpersonationBanner from "@/components/dashboard/impersonation-banner"
import { IDENTITY_CHANGED_KEY } from "@/lib/identity-events"
import { clearDiscussionDrafts } from "@/lib/discussion-drafts"
import { clearCreateTaskDrafts, pruneExpiredCreateTaskDrafts } from "@/lib/create-task-draft"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import { clearBriefDrafts } from "@/components/dashboard/project/brief-autosave"
import { clearStaffNoteDrafts } from "@/lib/review-note-draft"
import TaskViewOverlay from "@/components/dashboard/task-view/task-view-overlay"
import { ChatDock, ChatDockProvider } from "@/components/dashboard/chat/chat-dock"
import { monthFolderHref } from "@/lib/folder-navigation"

export default function DashboardShell({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading…</div>}>
    <ActiveWorkspaceProvider>
      <MyInvitationsProvider>
        <NotificationsProvider>
          <DashboardShellContent>{children}</DashboardShellContent>
        </NotificationsProvider>
      </MyInvitationsProvider>
    </ActiveWorkspaceProvider>
    </Suspense>
  )
}

function DashboardShellContent({
  children,
}: {
  children: React.ReactNode
}) {
  const [createWorkspaceProfileId, setCreateWorkspaceProfileId] = useState<string | null>(null)
  const [createProfileOpen, setCreateProfileOpen] = useState(false)
  const [impersonateOpen, setImpersonateOpen] = useState(false)
  const { user, loading, unauthorized } = useCurrentUser()
  const { status: presenceStatus, setStatus: setPresenceStatus } = usePresence(Boolean(user))
  const {
    workspaces,
    workspaceId,
    workspaceRole,
    access,
    loading: workspacesLoading,
    addWorkspace,
    addProfile,
  } = useActiveWorkspace()
  const router = useRouter()
  // D2 (WP3.B): one decision per page for every menu that lists it — the account menu, the rail and the Browse sheet —
  // from the same inputs as HQ's tiles.
  const pages = useMenuPages({ user, userLoading: loading })
  const welcome = useWelcome(user)

  useRealtimeNotifications()
  // V103: the account's time zone follows this browser's (deadline notices, e-mails and exports are written in it).
  useTimeZoneSync(user)

  useEffect(() => {
    if (!loading && unauthorized) {
      leaveForLogin()
    }
  }, [loading, unauthorized])

  // VQ-20: expired create-task drafts (client prices, wages, links) don't wait for the next create form to be dropped.
  useEffect(() => {
    pruneExpiredCreateTaskDrafts(Date.now())
  }, [])

  // A request anywhere in the dashboard hit a 401 that refreshing couldn't fix —
  // the session is gone (refresh token expired, revoked, or logged out elsewhere).
  useEffect(() => {
    function handleSessionExpired() {
      disconnectSocket()
      // Live drafts stay for a quick sign-in again; expired ones go now.
      pruneExpiredCreateTaskDrafts(Date.now())
      leaveForLogin()
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired)
  }, [])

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
    name: user?.displayName || user?.username || "Loading…",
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
      // VQ-20: this user's unsent create-task forms go too (without a loaded user, every one of them).
      clearCreateTaskDrafts(user?.id)
      clearBriefDrafts(user?.id)
      clearStaffNoteDrafts(user?.id)
      // The cached period lists carry admin-only totals: the next account must not see them.
      resetPayrollPeriodsCache()
      router.push("/login")
    }
  }

  const canManage = canManageWorkspace(workspaceRole)

  return (
    // Every member gets the Projects tree — an editor's is cut server-side to the projects their tasks are in, and
    // only admins (canManage) can change it.
    <ClientTreeProvider workspaceId={workspaceId} enabled={workspaceRole !== null} canManage={canManage} accessKey={JSON.stringify(access?.permissions)}>
      <ChatDockProvider>
      <AppShell
        bottomBar
        banner={
          user?.impersonator ? (
            <ImpersonationBanner viewingAs={currentUser.name} impersonator={user.impersonator} />
          ) : undefined
        }
        sidebar={
          <DashboardSidebar
            pages={pages}
            account={
              <AccountMenu
                user={currentUser}
                onLogout={handleLogout}
                presenceStatus={presenceStatus}
                onPresenceStatusChange={setPresenceStatus}
                pages={pages}
                canImpersonate={canImpersonate}
                onImpersonate={() => setImpersonateOpen(true)}
              />
            }
          />
        }
        navbar={
          <DashboardNavbar
            workspaceName={activeWorkspace?.name ?? null}
            workspacesLoading={workspacesLoading}
            onCreateWorkspace={() => setCreateProfileOpen(true)}
            whatsNewHintHidden={loading || welcome.pending}
          />
        }
        overlays={
          <>
            {canImpersonate && <ImpersonateDialog open={impersonateOpen} onOpenChange={setImpersonateOpen} />}
            {createWorkspaceProfileId && (
              <CreateWorkspaceDialog
                profileId={createWorkspaceProfileId}
                open
                onOpenChange={(open) => { if (!open) setCreateWorkspaceProfileId(null) }}
                onCreated={(folder) => { addWorkspace(folder); router.push(monthFolderHref(folder.id)) }}
              />
            )}
            <CreateProfileDialog
              open={createProfileOpen}
              onOpenChange={setCreateProfileOpen}
              onCreated={(p) => {
                addProfile(p)
                router.push("/dashboard/tasks")
                setCreateWorkspaceProfileId(p.id)
              }}
            />
            <TaskViewOverlay />
            {/* Task chats docked in the corner, Messenger-style — above the task view so one opened there stays. */}
            <ChatDock />
            <WelcomeDialog open={welcome.pending} onFinish={welcome.finish} />
          </>
        }
      >
        {children}
      </AppShell>
      </ChatDockProvider>
    </ClientTreeProvider>
  )
}

/**
 * A lost session leaves with a full page load, not router.replace: with the session gone, parts of the dashboard wait
 * on data that never comes, and a client-side transition waited behind them — the page stayed on "Loading…" instead of
 * reaching /login. A full load also drops every request still in flight and the API client's state.
 */
function leaveForLogin() {
  if (window.location.pathname !== "/login") window.location.replace("/login")
}
