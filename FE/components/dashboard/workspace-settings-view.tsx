"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, Box, LogOut, RotateCcw, Trash2 } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  deleteWorkspace,
  getWorkspaceTrash,
  leaveWorkspace,
  renameWorkspace,
  restoreWorkspace,
} from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { getIntegrations } from "@/lib/api"
import type { WorkspaceResponse } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import TeamAccessPanel from "@/components/dashboard/team-access-panel"
import IntegrationsPanel, { INTEGRATIONS_SCOPE_NOTE, integrationName } from "@/components/dashboard/integrations-panel"
import DownloadPolicyPanel from "@/components/dashboard/settings/download-policy-panel"
import PortalAppearancePanel from "@/components/dashboard/settings/portal-appearance-panel"
import PlanFeatureRow from "@/components/dashboard/settings/plan-feature-row"
import TeamPermissionsPanel from "@/components/dashboard/settings/team-permissions-panel"
import MemberPermissionsPanel from "@/components/dashboard/settings/member-permissions-panel"
import MediaWorkflowPanel from "@/components/dashboard/settings/media-workflow-panel"
import WorkloadCapacityPanel from "@/components/dashboard/settings/workload-capacity-panel"
import NotificationMatrixPanel from "@/components/dashboard/settings/notification-matrix-panel"
import PayrollSettingsPanel from "@/components/dashboard/settings/payroll-settings-panel"
import { useEntitlements } from "@/lib/hooks/use-entitlements"

export type WorkspaceSettingsTab = "general" | "team" | "portal" | "media" | "notifications" | "trash"
type Tab = WorkspaceSettingsTab

/**
 * QA S6 (BUG-S6-009) — why a rename was refused, in the renamer's words.
 *
 * <p>The server already tells these apart: 1107 another live folder in this agency holds the name (a partial unique
 * index on (profileId, name) WHERE status=ACTIVE decides it, so a folder in the trash never blocks one), 1109 this
 * folder is itself in the trash. Its own text is Vietnamese, so the codes are mapped here rather than shown raw —
 * the same mistake BUG-S6-003 was about.
 */
export function renameErrorMessage(err: unknown, name: string): string {
  switch (apiErrorCode(err)) {
    case 1107:
      return `Another folder in this agency is already called “${name}”. Pick a different name.`
    case 1109:
      return "This folder is in the trash. Restore it before renaming."
    default:
      // English only: the server's own text is Vietnamese.
      return apiErrorMessage(err, "Couldn't rename the folder. Please try again.")
  }
}

export default function WorkspaceSettingsView({
  initialTab,
  integrationResult,
}: {
  initialTab?: Tab
  /** Set when coming back from a Google Drive / Dropbox consent screen. */
  integrationResult?: { provider: string; status: string } | null
} = {}) {
  const router = useRouter()
  const { user: currentUser } = useCurrentUser()
  const {
    profile,
    profiles,
    workspaces,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { entitlements, hasFeature } = useEntitlements(profile?.id ?? null)

  const [requestedTab, setTab] = useState<Tab>(initialTab ?? "general")
  const [error, setError] = useState<string | null>(null)

  /**
   * Say how the connection went once, then drop the result from the address so a reload doesn't repeat it.
   *
   * QA S6 (BUG-S6-013): "connected" is asked of the server, not believed from the address. The toast used to be
   * chosen by the query string alone, so opening
   * `/auth/oauth2/callback?integration=google&status=connected` by hand announced "Google Drive connected" while the
   * Storage block below it still read "Not connected" — the one line a person would trust to know whether to try
   * again. Nothing was connected either way; only the message was wrong.
   */
  const integrationToastShown = useRef(false)
  useEffect(() => {
    if (!integrationResult || integrationToastShown.current || !workspaceId) return
    integrationToastShown.current = true
    const name = integrationName(integrationResult.provider)
    const cancelled = integrationResult.status === "cancelled"
    const didNotConnect = () =>
      cancelled
        ? toast.add({ type: "info", title: `${name} wasn't connected`, description: "The consent screen was cancelled." })
        : toast.add({
            type: "error",
            title: `Couldn't connect ${name}`,
            description: "The connection didn't go through. Try again.",
          })

    if (integrationResult.status !== "connected") {
      didNotConnect()
    } else {
      void getIntegrations(workspaceId)
        .then((connections) => {
          if (connections.some((c) => c.provider === integrationResult.provider)) {
            toast.add({ type: "success", title: `${name} connected` })
          } else {
            didNotConnect()
          }
        })
        // The connection may well have been made; we just couldn't confirm it, so don't claim either way.
        .catch(() =>
          toast.add({
            type: "info",
            title: `Couldn't check ${name}`,
            description: "Reload this page to see whether it connected.",
          })
        )
    }
    window.history.replaceState(null, "", "/dashboard/settings/workspace?tab=media")
  }, [integrationResult, workspaceId])

  const [leaveOpen, setLeaveOpen] = useState(false)
  // QA S6 (BUG-S6-009): null while not renaming; the draft name while the row is an input.
  const [nameDraft, setNameDraft] = useState<string | null>(null)
  const [savingName, setSavingName] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmName, setDeleteConfirmName] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const [trash, setTrash] = useState<WorkspaceResponse[]>([])
  const [trashLoading, setTrashLoading] = useState(true)
  const [trashLoaded, setTrashLoaded] = useState(false)
  const [busyTrashId, setBusyTrashId] = useState<string | null>(null)

  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const isOwner = workspaceRole === "OWNER"
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  // Only the Profile OWNER can see the trash (`getWorkspaceTrash` is OWNER-only server-side).
  const canSeeTrash = profile?.role === "OWNER"
  // A link to the Trash tab that this person cannot see opens General instead of an empty page (BUG-S1-009).
  const tab: Tab = requestedTab === "trash" && profile && !canSeeTrash ? "general" : requestedTab
  // Cross-team access: managing it needs ADMIN+ on this team; requesting it needs ADMIN+ on any team.
  const canManageTeamAccess = profile?.role === "OWNER" || profile?.role === "ADMIN"
  const canRequestTeamAccess = profiles.some((p) => p.role === "OWNER" || p.role === "ADMIN")

  const owners = useMemo(() => members.filter((m) => m.role === "OWNER"), [members])
  const isSoleOwner = isOwner && owners.length === 1 && owners[0]?.userId === currentUser?.id

  function openTab(next: Tab) {
    setTab(next)
  }

  // `?tab=trash` opens on this tab without a click, so the list loads here (it would sit on "Loading" otherwise).
  useEffect(() => {
    if (tab !== "trash" || !canSeeTrash || !profile || trashLoaded) return
    let cancelled = false
    getWorkspaceTrash(profile.id)
      .then((res) => {
        if (cancelled) return
        setTrash(res.data)
        setTrashLoaded(true)
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, "Failed to load trash."))
      })
      .finally(() => {
        if (!cancelled) setTrashLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [tab, canSeeTrash, profile, trashLoaded])

  async function handleRename() {
    if (!workspaceId || !workspace || nameDraft === null) return
    const next = nameDraft.trim()
    // The server treats renaming to the current name as a no-op; don't spend a request on it.
    if (!next || next === workspace.name) {
      setNameDraft(null)
      return
    }
    setSavingName(true)
    try {
      await renameWorkspace(workspaceId, next)
      setNameDraft(null)
      toast.add({ type: "success", title: `Folder renamed to ${next}` })
      reloadWorkspace()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't rename the folder", description: renameErrorMessage(err, next) })
    } finally {
      setSavingName(false)
    }
  }

  async function handleLeave() {
    if (!workspaceId) return
    setSubmitting(true)
    try {
      await leaveWorkspace(workspaceId)
      setLeaveOpen(false)
      toast.add({ type: "success", title: "You left the folder" })
      reloadWorkspace()
      router.push("/dashboard")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't leave the folder",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete() {
    if (!workspaceId) return
    setSubmitting(true)
    try {
      await deleteWorkspace(workspaceId)
      setDeleteOpen(false)
      setDeleteConfirmName("")
      toast.add({
        type: "success",
        title: "Folder deleted",
        description: "It's in trash and recoverable for 30 days.",
      })
      reloadWorkspace()
      router.push("/dashboard")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the folder",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRestore(target: WorkspaceResponse) {
    setBusyTrashId(target.id)
    try {
      await restoreWorkspace(target.id)
      setTrash((prev) => prev.filter((w) => w.id !== target.id))
      toast.add({ type: "success", title: `"${target.name}" restored` })
      reloadWorkspace()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't restore the folder",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusyTrashId(null)
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId || !workspace) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <div className="flex items-center gap-1.5">
          <h1 className="font-heading text-2xl font-semibold text-foreground">Folder settings</h1>
          {/* Scope first: these apply to this folder — the agency-wide panels and personal preferences say so. */}
          <HelpTip
            topic="Folder settings"
            content="Settings apply to this folder. The portal's look, the notification defaults and access from other agencies apply to the whole agency. Personal preferences are labelled where they appear."
          />
        </div>
        <p className="text-xs text-muted-foreground">{workspace.name}</p>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {/* Six tabs don't fit a phone: the strip scrolls sideways instead of pushing the page wider. */}
      <Tabs value={tab} onValueChange={(v) => openTab(v as Tab)} className="max-w-full self-start">
        <TabsList className="no-scrollbar max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="team">Team permissions</TabsTrigger>
          <TabsTrigger value="portal">Client portal</TabsTrigger>
          <TabsTrigger value="media">Media &amp; workflow</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          {canSeeTrash && <TabsTrigger value="trash">Trash</TabsTrigger>}
        </TabsList>
      </Tabs>

      {tab === "general" && (
        <div className="flex flex-col gap-5">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
              <h2 className="text-sm font-semibold text-foreground">Folder</h2>
              <HelpTip
                topic="Folder"
                content={isWorkspaceAdmin ? "Only the name can be changed here." : "Read-only — ask an Admin to rename this folder."}
              />
            </div>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 text-sm">
              <span className="text-muted-foreground">Name</span>
              {nameDraft === null ? (
                <span className="flex items-center gap-2">
                  <span className="font-medium text-foreground">{workspace.name}</span>
                  {isWorkspaceAdmin && (
                    <Button size="sm" variant="ghost" onClick={() => setNameDraft(workspace.name)}>Rename</Button>
                  )}
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <input
                    aria-label="Folder name"
                    value={nameDraft}
                    maxLength={100}
                    disabled={savingName}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="h-8 w-56 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                  <Button
                    size="sm"
                    onClick={() => void handleRename()}
                    disabled={savingName || nameDraft.trim().length === 0}
                  >
                    {savingName ? "Saving..." : "Save"}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={savingName} onClick={() => setNameDraft(null)}>Cancel</Button>
                </span>
              )}
            </div>
            <div className="flex items-center justify-between border-b border-border px-5 py-3 text-sm">
              <span className="text-muted-foreground">Created</span>
              <span className="font-medium text-foreground">{formatDateLabel(workspace.createdAt)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border px-5 py-3 text-sm">
              <span className="text-muted-foreground">Members</span>
              <span className="font-medium text-foreground">{members.length}</span>
            </div>
            <div className="flex items-center justify-between px-5 py-3 text-sm">
              <span className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Marketplace</span>
                <HelpTip topic="Marketplace" content="Managed on the folder's own page." />
              </span>
              <span className="font-medium text-foreground">{workspace.marketplaceOpen ? "Open" : "Closed"}</span>
            </div>
          </Card>

          {/* Payroll round E2: whether the Monthly rank (Reports & Analytics) counts adjustments. Off by default. */}
          <PayrollSettingsPanel key={workspaceId} workspaceId={workspaceId} canEdit={isWorkspaceAdmin} />

          {/* VX-E16: shown locked — no plan has workload, and nothing calculates capacity yet. */}
          <WorkloadCapacityPanel
            workspaceId={workspaceId}
            members={members}
            canReadTeam={isWorkspaceAdmin}
            available={hasFeature("WORKLOAD")}
          />

          <Card className="overflow-hidden border-destructive/30 p-0">
            <div className="border-b border-destructive/30 bg-destructive/5 px-5 py-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
                <AlertTriangle className="size-4" />
                Danger zone
              </h2>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-foreground">Leave this folder</p>
                  {!isSoleOwner && (
                    <HelpTip
                      topic="leaving this folder"
                      content="You'll lose access immediately. An Owner or Supervisor of the folder can invite you again later."
                    />
                  )}
                </div>
                {/* Why Leave is disabled: the one thing to act on here, so it stays in view. */}
                {isSoleOwner && (
                  <p className="mt-0.5 max-w-sm text-xs text-muted-foreground">
                    You&apos;re the only Owner — make another member Owner or delete the folder instead.
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                className="shrink-0 gap-1.5"
                disabled={isSoleOwner}
                onClick={() => setLeaveOpen(true)}
              >
                <LogOut className="size-4" />
                Leave
              </Button>
            </div>

            {isOwner && (
              <div className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-foreground">Delete this folder</p>
                  <HelpTip
                    topic="deleting this folder"
                    content="Moves it to trash for 30 days. Tasks, comments, and members go with it — restorable, not gone for good."
                  />
                </div>
                <Button
                  variant="outline"
                  className="shrink-0 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "team" && (
        <div className="flex flex-col gap-8">
          <TeamPermissionsPanel key={workspaceId} workspaceId={workspaceId} canEdit={isWorkspaceAdmin} />
          <MemberPermissionsPanel key={`member-access:${workspaceId}`} workspaceId={workspaceId} />
          {(canManageTeamAccess || canRequestTeamAccess) && (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-1.5">
                <h2 className="font-heading text-lg font-semibold">Access from other agencies</h2>
                <HelpTip
                  topic="Access from other agencies"
                  content="Applies to the whole agency, across its folders."
                />
              </div>
              <TeamAccessPanel
                key={profile.id}
                profile={profile}
                canManage={canManageTeamAccess}
                canRequest={canRequestTeamAccess}
                currentUserId={currentUser?.id ?? null}
              />
            </section>
          )}
        </div>
      )}

      {tab === "portal" && (
        <div className="flex flex-col gap-3">
          {profile && <PortalAppearancePanel key={profile.id} profileId={profile.id} />}
          {workspaceId && (
            <div className="mt-4">
              <DownloadPolicyPanel key={workspaceId} workspaceId={workspaceId} canEdit={isWorkspaceAdmin} />
            </div>
          )}
          <div className="mt-4 flex items-center gap-1.5">
            <h2 className="font-heading text-lg font-semibold">Portal features</h2>
            <HelpTip
              topic="Portal features"
              content="What clients can see and do. Portal access itself is switched on per client, on the Brands page."
            />
          </div>
          <PlanFeatureRow
            title="Client portal"
            description="Clients sign in to follow their projects, send requests and approve work."
            available={hasFeature("CLIENT_PORTAL")}
            detail={
              entitlements?.portalClients != null ? `Up to ${entitlements.portalClients} clients` : "Unlimited clients"
            }
            href="/dashboard/clients"
            hrefLabel="Manage portal access per client"
          />
          <PlanFeatureRow
            title="Password-protected portal links"
            description="Put a password on the portal links you give clients."
            available={hasFeature("SHARE_LINK_PROTECTION")}
          />
          <PlanFeatureRow
            title="White label"
            description="Remove “Powered by HustlyTasker” from the portal and from review links."
            available={hasFeature("WHITE_LABEL")}
          />
          <PlanFeatureRow
            title="Client intake"
            description="Turn requests clients send from the portal into tasks with one click."
            available={hasFeature("CLIENT_INTAKE")}
            href="/dashboard/task-requests"
            hrefLabel="Open task requests"
          />
          <PlanLink />
        </div>
      )}

      {tab === "media" && (
        <div className="flex flex-col gap-6">
          <MediaWorkflowPanel
            key={workspaceId}
            workspaceId={workspaceId}
            canEdit={isWorkspaceAdmin}
            onOpenTeamPermissions={() => openTab("team")}
          />
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-1.5">
              <h2 className="font-heading text-lg font-semibold">Review</h2>
              <HelpTip topic="Review" content="How cuts are reviewed on the task review page." />
            </div>
            <PlanFeatureRow
              title="Version compare"
              description="Play two versions of a cut side by side while reviewing."
              available={hasFeature("VERSION_COMPARE")}
            />
            <PlanLink />
          </section>
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-1.5">
              <h2 className="font-heading text-lg font-semibold">Storage connections</h2>
              <HelpTip
                topic="Storage connections"
                content={["Bring footage in from the drives your team already uses.", INTEGRATIONS_SCOPE_NOTE]}
              />
            </div>
            <IntegrationsPanel key={workspaceId} workspaceId={workspaceId} />
          </section>
        </div>
      )}

      {tab === "notifications" && profile && (
        <NotificationMatrixPanel key={profile.id} profileId={profile.id} canEdit={canManageTeamAccess} />
      )}

      {tab === "notifications" && (
        <Card className="flex flex-col gap-2 p-5">
          <span className="w-fit rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            Personal · only you
          </span>
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold">Your notifications</h2>
            <HelpTip
              topic="Your notifications"
              content="Notifications are set per person, not for the whole folder — changing them here doesn't affect anyone else."
            />
          </div>
          <Link
            href="/dashboard/notifications/preferences"
            className="w-fit text-sm font-medium underline underline-offset-2"
          >
            Open your notification preferences
          </Link>
        </Card>
      )}

      {tab === "trash" && canSeeTrash && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Deleted folders</h2>
            <HelpTip
              topic="Deleted folders"
              content={`Every folder deleted across ${profile.name} — not just this one.`}
            />
          </div>
          <Card className="overflow-hidden p-0">
            {trashLoading ? (
              <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading…</p>
            ) : trash.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
                <Box className="size-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Nothing in trash.</p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-border">
                {trash.map((w) => (
                  <div key={w.id} className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar className="size-9 rounded-lg">
                      <AvatarFallback className="rounded-lg">{getInitials(w.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{w.name}</p>
                      {/* The trash list carries no deletion date — only when the workspace was created. */}
                      <p className="text-xs text-muted-foreground">Created {formatDateLabel(w.createdAt)}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      disabled={busyTrashId === w.id}
                      onClick={() => handleRestore(w)}
                    >
                      <RotateCcw className="size-3.5" />
                      {busyTrashId === w.id ? "Restoring..." : "Restore"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Leave confirmation */}
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave {workspace.name}?</DialogTitle>
            <DialogDescription>You&apos;ll need a new invitation to get back in.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleLeave} disabled={submitting}>
              {submitting ? "Leaving..." : "Leave folder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog
        open={deleteOpen}
        onOpenChange={(next) => {
          setDeleteOpen(next)
          if (!next) setDeleteConfirmName("")
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {workspace.name}?</DialogTitle>
            <DialogDescription>It moves to trash and can be restored within 30 days.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="delete-confirm" className="text-sm text-foreground">
              Type <span className="font-semibold">{workspace.name}</span> to confirm.
            </label>
            <input
              id="delete-confirm"
              value={deleteConfirmName}
              onChange={(e) => setDeleteConfirmName(e.target.value)}
              autoComplete="off"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={submitting || deleteConfirmName !== workspace.name}
              onClick={handleDelete}
            >
              {submitting ? "Deleting..." : "Delete folder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Where a locked plan feature can be unlocked. */
function PlanLink() {
  return (
    <Link href="/dashboard/settings/billing" className="w-fit text-xs text-muted-foreground underline underline-offset-2">
      See plans and billing
    </Link>
  )
}
