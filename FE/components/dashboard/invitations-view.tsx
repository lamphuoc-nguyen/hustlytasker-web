"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Mail,
  MoreHorizontal,
  Search,
  X,
  XCircle,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import {
  ApiError,
  getInvitationHistory,
  getProfileMembers,
  revokeInvitation,
} from "@/lib/api"
import type {
  InvitationStatus,
  ProfileMemberResponse,
  WorkspaceInvitationResponse,
  WorkspaceRole,
} from "@/lib/api"
import {
  formatDateLabel,
  formatExpiry,
  formatInvitationStatus,
  formatRole,
  type ExpiryUrgency,
} from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import InviteDialog from "@/components/dashboard/invite-dialog"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

const FILTERS: { label: string; status: InvitationStatus | "ALL" }[] = [
  { label: "All invites", status: "ALL" },
  { label: "Pending", status: "PENDING" },
  { label: "Accepted", status: "ACCEPTED" },
  { label: "Declined", status: "DECLINED" },
  { label: "Revoked", status: "REVOKED" },
  { label: "Expired", status: "EXPIRED" },
]

const ROWS_PER_PAGE_OPTIONS = ["10", "25", "50"] as const

const roleDotStyles: Record<WorkspaceRole, string> = {
  OWNER: "bg-foreground/60",
  ADMIN: "bg-violet-500",
  MEMBER: "bg-emerald-500",
}

const statusPillStyles: Record<InvitationStatus, string> = {
  PENDING: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  ACCEPTED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  DECLINED: "bg-muted text-muted-foreground",
  REVOKED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-destructive/10 text-destructive",
}

const statusDotStyles: Record<InvitationStatus, string> = {
  PENDING: "bg-amber-500",
  ACCEPTED: "bg-emerald-500",
  DECLINED: "bg-muted-foreground",
  REVOKED: "bg-muted-foreground",
  EXPIRED: "bg-destructive",
}

const expiresTextStyles: Record<ExpiryUrgency, string> = {
  normal: "text-muted-foreground",
  soon: "font-medium text-amber-600 dark:text-amber-400",
  today: "font-semibold text-amber-600 dark:text-amber-400",
  expired: "font-medium text-destructive",
  resolved: "text-muted-foreground",
}

interface PersonInfo {
  label: string
  avatarUrl?: string
}

function personInfo(
  userId: string,
  membersById: Map<string, ProfileMemberResponse>
): PersonInfo {
  const member = membersById.get(userId)
  if (!member) return { label: userId }
  return { label: member.displayName || member.username, avatarUrl: member.avatarUrl ?? undefined }
}

function RoleTag({ role }: { role: WorkspaceRole }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-foreground">
      <span className={cn("size-2 rounded-full", roleDotStyles[role])} />
      {formatRole(role)}
    </span>
  )
}

function StatusPill({ status }: { status: InvitationStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        statusPillStyles[status]
      )}
    >
      <span className={cn("size-1.5 rounded-full", statusDotStyles[status])} />
      {formatInvitationStatus(status)}
    </span>
  )
}

function RowActions({
  invitation,
  onRevoke,
}: {
  invitation: WorkspaceInvitationResponse
  onRevoke: (invitation: WorkspaceInvitationResponse) => void
}) {
  if (invitation.status !== "PENDING") {
    return <span className="text-muted-foreground">&mdash;</span>
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label="More actions"
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem variant="destructive" onClick={() => onRevoke(invitation)}>
          <XCircle aria-hidden="true" />
          Revoke invite
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function InvitationsView() {
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  const [items, setItems] = useState<WorkspaceInvitationResponse[]>([])
  const [membersById, setMembersById] = useState<Map<string, ProfileMemberResponse>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [filter, setFilter] = useState<(typeof FILTERS)[number]["status"]>("ALL")
  const [query, setQuery] = useState("")
  const [rowsPerPage, setRowsPerPage] = useState<(typeof ROWS_PER_PAGE_OPTIONS)[number]>("10")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [reloadToken, setReloadToken] = useState(0)
  const reloadInvitations = useCallback(() => setReloadToken((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!profile || !workspaceId) {
        if (!cancelled && !workspaceLoading) setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const [historyRes, membersRes] = await Promise.all([
          getInvitationHistory(profile.id, workspaceId),
          getProfileMembers(profile.id),
        ])
        if (cancelled) return
        setItems(historyRes.data)
        setMembersById(new Map(membersRes.data.map((m) => [m.userId, m])))
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load invitations.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [profile, workspaceId, workspaceLoading, reloadToken])

  const pendingCount = items.filter((i) => i.status === "PENDING").length
  const expiredCount = items.filter((i) => i.status === "EXPIRED").length

  const filtered = useMemo(() => {
    return items.filter((invitation) => {
      const matchesFilter = filter === "ALL" || invitation.status === filter
      const q = query.trim().toLowerCase()
      const invitee = personInfo(invitation.invitedUserId, membersById)
      const inviter = personInfo(invitation.invitedById, membersById)
      const matchesQuery =
        !q ||
        invitee.label.toLowerCase().includes(q) ||
        inviter.label.toLowerCase().includes(q)
      return matchesFilter && matchesQuery
    })
  }, [items, filter, query, membersById])

  const perPage = Number(rowsPerPage)
  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const startIndex = filtered.length === 0 ? 0 : (currentPage - 1) * perPage + 1
  const endIndex = Math.min(currentPage * perPage, filtered.length)
  const rows = filtered.slice((currentPage - 1) * perPage, currentPage * perPage)

  function goToPage(p: number) {
    setPage(Math.min(Math.max(p, 1), pageCount))
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allRowsSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))

  function toggleAllRows() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allRowsSelected) {
        rows.forEach((r) => next.delete(r.id))
      } else {
        rows.forEach((r) => next.add(r.id))
      }
      return next
    })
  }

  function clearSelection() {
    setSelected(new Set())
  }

  async function revokeOne(invitation: WorkspaceInvitationResponse) {
    if (!workspaceId) return
    try {
      await revokeInvitation(workspaceId, invitation.id)
      reloadInvitations()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke invite.")
    }
    setSelected((prev) => {
      const next = new Set(prev)
      next.delete(invitation.id)
      return next
    })
  }

  async function revokeSelected() {
    if (!workspaceId) return
    const targets = items.filter((i) => selected.has(i.id) && i.status === "PENDING")
    try {
      await Promise.all(targets.map((i) => revokeInvitation(workspaceId, i.id)))
      reloadInvitations()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke invites.")
    }
    clearSelection()
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError)
    return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">
            Invitations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {items.length} visible &bull; {pendingCount} pending &bull;{" "}
            {expiredCount} expired
          </p>
        </div>
        <InviteDialog workspaceId={workspaceId} onInvited={reloadInvitations} />
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {selected.size} {selected.size === 1 ? "invite" : "invites"} selected
            </p>
            <p className="text-xs text-muted-foreground">
              Revoke the selected pending invitations in one step.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={revokeSelected}
            >
              <Ban className="size-3.5" />
              Revoke
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={clearSelection}>
              <X className="size-3.5" />
              Clear
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Search invites..."
              className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          <Select
            value={filter}
            onValueChange={(value) => {
              setFilter(value as (typeof FILTERS)[number]["status"])
              setPage(1)
            }}
          >
            <SelectTrigger className="h-9 w-40 justify-between rounded-lg border-border px-3 text-sm font-medium text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FILTERS.map((f) => (
                <SelectItem key={f.status} value={f.status}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="w-10 px-5 py-3">
                  <Checkbox
                    checked={allRowsSelected}
                    onCheckedChange={toggleAllRows}
                    aria-label="Select all invites on this page"
                  />
                </th>
                <th className="px-2 py-3 font-medium">Invited user</th>
                <th className="px-5 py-3 font-medium">Role</th>
                <th className="px-5 py-3 font-medium">Invited by</th>
                <th className="px-5 py-3 font-medium">Sent</th>
                <th className="px-5 py-3 font-medium">Expires</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="w-10 px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-muted-foreground">
                    Loading invitations...
                  </td>
                </tr>
              ) : (
                <>
                  {rows.map((invitation, i) => {
                    const invitee = personInfo(invitation.invitedUserId, membersById)
                    const inviter = personInfo(invitation.invitedById, membersById)
                    const expiry = formatExpiry(
                      invitation.status,
                      invitation.expiresAt,
                      invitation.respondedAt
                    )
                    return (
                      <tr
                        key={invitation.id}
                        className={cn(
                          "border-b border-border last:border-0",
                          i % 2 === 1 && "bg-muted/30"
                        )}
                      >
                        <td className="px-5 py-3">
                          <Checkbox
                            checked={selected.has(invitation.id)}
                            onCheckedChange={() => toggleRow(invitation.id)}
                            aria-label={`Select invite for ${invitee.label}`}
                          />
                        </td>
                        <td className="px-2 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                              <Mail className="size-4" />
                            </span>
                            <div className="flex flex-col">
                              <span className="font-medium text-foreground">
                                {invitee.label}
                              </span>
                              <span className="font-mono text-xs text-muted-foreground">
                                {invitation.id}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <RoleTag role={invitation.role} />
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <Avatar size="sm">
                              <AvatarImage src={inviter.avatarUrl} alt={inviter.label} />
                              <AvatarFallback className="text-[10px]">
                                {getInitials(inviter.label)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-medium text-foreground">{inviter.label}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-muted-foreground">
                          {formatDateLabel(invitation.createdAt)}
                        </td>
                        <td className="px-5 py-3">
                          <span className={expiresTextStyles[expiry.urgency]}>{expiry.label}</span>
                        </td>
                        <td className="px-5 py-3">
                          <StatusPill status={invitation.status} />
                        </td>
                        <td className="px-5 py-3 text-right">
                          <RowActions invitation={invitation} onRevoke={revokeOne} />
                        </td>
                      </tr>
                    )
                  })}

                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-sm text-muted-foreground">
                        No invitations match your search.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Rows per page
          <Select
            value={rowsPerPage}
            onValueChange={(value) => {
              setRowsPerPage(value as (typeof ROWS_PER_PAGE_OPTIONS)[number])
              setPage(1)
            }}
          >
            <SelectTrigger className="h-8 w-[68px] justify-between rounded-lg border-border px-2.5 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              {ROWS_PER_PAGE_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {filtered.length === 0
              ? "0 of 0"
              : `${startIndex} - ${endIndex} of ${filtered.length}`}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => goToPage(p)}
                className={cn(
                  "flex size-8 items-center justify-center rounded-lg text-sm font-medium transition-colors",
                  p === currentPage
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:bg-muted"
                )}
              >
                {p}
              </button>
            ))}
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
