"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, ArrowRightLeft, Box, LogOut, RotateCcw, Trash2 } from "lucide-react"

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
  restoreWorkspace,
  rolloverWorkspace,
} from "@/lib/api"
import type { WorkspaceResponse } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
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

type Tab = "general" | "trash"

export default function WorkspaceSettingsView() {
  const router = useRouter()
  const { user: currentUser } = useCurrentUser()
  const {
    profile,
    workspaces,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
    switchToWorkspace,
  } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const [tab, setTab] = useState<Tab>("general")
  const [error, setError] = useState<string | null>(null)

  const [leaveOpen, setLeaveOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmName, setDeleteConfirmName] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const [rolloverOpen, setRolloverOpen] = useState(false)
  const [rollingOver, setRollingOver] = useState(false)

  const [trash, setTrash] = useState<WorkspaceResponse[]>([])
  const [trashLoading, setTrashLoading] = useState(true)
  const [trashLoaded, setTrashLoaded] = useState(false)
  const [busyTrashId, setBusyTrashId] = useState<string | null>(null)

  const workspace = workspaces.find((w) => w.id === workspaceId) ?? null
  const isOwner = workspaceRole === "OWNER"
  const canRollover = canManageWorkspace(workspaceRole)
  // Only the Profile OWNER can see the trash (`getWorkspaceTrash` is OWNER-only server-side).
  const canSeeTrash = profile?.role === "OWNER"

  const owners = useMemo(() => members.filter((m) => m.role === "OWNER"), [members])
  const isSoleOwner = isOwner && owners.length === 1 && owners[0]?.userId === currentUser?.id

  async function loadTrash() {
    if (!profile) return
    setTrashLoading(true)
    try {
      const res = await getWorkspaceTrash(profile.id)
      setTrash(res.data)
      setTrashLoaded(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load trash.")
    } finally {
      setTrashLoading(false)
    }
  }

  function openTab(next: Tab) {
    setTab(next)
    if (next === "trash" && !trashLoaded) loadTrash()
  }

  async function handleLeave() {
    if (!workspaceId) return
    setSubmitting(true)
    try {
      await leaveWorkspace(workspaceId)
      setLeaveOpen(false)
      toast.add({ type: "success", title: "You left the workspace" })
      reloadWorkspace()
      router.push("/dashboard")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't leave workspace",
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
        title: "Workspace deleted",
        description: "It's in trash and recoverable for 30 days.",
      })
      reloadWorkspace()
      router.push("/dashboard")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete workspace",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRollover() {
    if (!workspaceId) return
    setRollingOver(true)
    try {
      const { data } = await rolloverWorkspace(workspaceId)
      setRolloverOpen(false)
      toast.add({
        type: "success",
        title: `Rolled over to ${data.newWorkspaceName}`,
        description:
          data.tasksCopied > 0
            ? `${data.tasksCopied} task(s) carried over.`
            : "Task carry-over isn't available yet — anything still in progress needs to be recreated there.",
      })
      await switchToWorkspace(data.newWorkspaceId)
      router.push("/dashboard/tasks")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't roll over workspace",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setRollingOver(false)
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
        title: "Couldn't restore workspace",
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
        <p className="text-xs text-muted-foreground">{profile.name}</p>
        <h1 className="font-heading text-2xl font-semibold text-foreground">Workspace settings</h1>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <Tabs value={tab} onValueChange={(v) => openTab(v as Tab)} className="self-start">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          {canSeeTrash && <TabsTrigger value="trash">Trash</TabsTrigger>}
        </TabsList>
      </Tabs>

      {tab === "general" && (
        <div className="flex flex-col gap-5">
          <Card className="overflow-hidden p-0">
            <div className="border-b border-border px-5 py-3">
              <h2 className="text-sm font-semibold text-foreground">Workspace</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Read-only — there&apos;s no rename yet, ask engineering if you need one.
              </p>
            </div>
            <div className="flex items-center justify-between border-b border-border px-5 py-3 text-sm">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium text-foreground">{workspace.name}</span>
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
              <span className="text-muted-foreground">Marketplace</span>
              <span className="font-medium text-foreground">
                {workspace.marketplaceOpen ? "Open" : "Closed"} — managed from the Tasks page
              </span>
            </div>
          </Card>

          {canRollover && (
            <Card className="flex items-center justify-between gap-4 p-5">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Roll over to next cycle</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Creates a new workspace for next month with the same members. Doesn&apos;t touch this one.
                </p>
              </div>
              <Button variant="outline" className="shrink-0 gap-1.5" onClick={() => setRolloverOpen(true)}>
                <ArrowRightLeft className="size-4" />
                Roll over
              </Button>
            </Card>
          )}

          <Card className="overflow-hidden border-destructive/30 p-0">
            <div className="border-b border-destructive/30 bg-destructive/5 px-5 py-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
                <AlertTriangle className="size-4" />
                Danger zone
              </h2>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <p className="text-sm font-semibold text-foreground">Leave this workspace</p>
                <p className="mt-0.5 max-w-sm text-xs text-muted-foreground">
                  {isSoleOwner
                    ? "You're the only owner — promote another member or delete the workspace instead."
                    : "You'll lose access immediately. Another admin can re-invite you later."}
                </p>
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
                <div>
                  <p className="text-sm font-semibold text-foreground">Delete this workspace</p>
                  <p className="mt-0.5 max-w-sm text-xs text-muted-foreground">
                    Moves it to trash for 30 days. Tasks, comments, and members go with it — restorable, not
                    gone for good.
                  </p>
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

      {tab === "trash" && canSeeTrash && (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            Every workspace deleted across {profile.name} — not just this one.
          </p>
          <Card className="overflow-hidden p-0">
            {trashLoading ? (
              <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading trash...</p>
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
                      <p className="text-xs text-muted-foreground">Deleted {formatDateLabel(w.createdAt)}</p>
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
              {submitting ? "Leaving..." : "Leave workspace"}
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
              {submitting ? "Deleting..." : "Delete workspace"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollover confirmation */}
      <Dialog open={rolloverOpen} onOpenChange={setRolloverOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Roll {workspace.name} over?</DialogTitle>
            <DialogDescription>
              Creates a new workspace for next month with the same members. You&apos;ll switch to it
              immediately — this workspace stays exactly as it is.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRolloverOpen(false)} disabled={rollingOver}>
              Cancel
            </Button>
            <Button onClick={handleRollover} disabled={rollingOver}>
              {rollingOver ? "Rolling over..." : "Roll over"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
