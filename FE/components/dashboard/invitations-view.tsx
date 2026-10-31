"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { Ban, CircleDot, EllipsisVerticalIcon, Mail, SearchIcon, XCircle, XIcon } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import {
  ApiError,
  getAgencyInvitations,
  getInvitationHistory,
  getProfileMembers,
  revokeAgencyInvitation,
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
import {
  DataGrid,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import {
  DataGridTable,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge } from "@/components/reui/badge"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterField, FilterOption, FilterQuery } from "@/components/reui/filters/filters-types"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import InviteDialog from "@/components/dashboard/invite-dialog"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

const STATUSES: InvitationStatus[] = ["PENDING", "ACCEPTED", "DECLINED", "REVOKED", "EXPIRED"]

const ROLES: WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER"]

// Matches the role-pill design on the Team Members page (members-view.tsx).
// No `border` on any of these — one variant carrying a border while its
// siblings don't makes that pill render a couple pixels larger than the
// rest of the column, so all three stay border-free for even sizing.
const rolePillStyles: Record<WorkspaceRole, string> = {
  OWNER: "bg-amber-500/15 text-amber-800 dark:text-amber-400",
  ADMIN: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  MEMBER: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-400",
}

const statusPillStyles: Record<InvitationStatus, string> = {
  PENDING: "bg-amber-500/15 text-amber-800 dark:text-amber-400",
  ACCEPTED: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-400",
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
  soon: "font-medium text-amber-800 dark:text-amber-400",
  today: "font-semibold text-amber-800 dark:text-amber-400",
  expired: "font-medium text-destructive",
  resolved: "text-muted-foreground",
}

// Same tones as `statusPillStyles`/`statusDotStyles`, restyled as bordered
// badges for the filter chip — the tint alone reads too quiet against a
// chip's own border. Matches the role-filter design on the Team Members page
// (members-view.tsx's `roleFilterTones`).
const statusFilterTones: Record<InvitationStatus, { dot: string; badge: string }> = {
  PENDING: {
    dot: "bg-amber-500",
    badge:
      "border-amber-500/20 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  },
  ACCEPTED: {
    dot: "bg-emerald-500",
    badge:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  DECLINED: {
    dot: "bg-muted-foreground/50",
    badge: "border-border bg-muted text-muted-foreground",
  },
  REVOKED: {
    dot: "bg-muted-foreground/50",
    badge: "border-border bg-muted text-muted-foreground",
  },
  EXPIRED: {
    dot: "bg-destructive",
    badge:
      "border-destructive/20 bg-destructive/10 text-destructive dark:border-destructive/25 dark:bg-destructive/15",
  },
}

function StatusSwatch({ status }: { status: InvitationStatus }) {
  return <span className={cn("size-2.5 shrink-0 rounded-full", statusFilterTones[status].dot)} />
}

const statusFilterOptions: FilterOption[] = STATUSES.map((status) => ({
  value: status,
  label: formatInvitationStatus(status),
  icon: <StatusSwatch status={status} />,
}))

const invitationFilterFields: FilterField[] = [
  {
    id: "status",
    label: "Status",
    type: "multiselect",
    defaultOperator: "is_any_of",
    options: statusFilterOptions,
    searchable: false,
    renderValue: ({ options }) => {
      if (options.length === 0) return <>any status</>
      return (
        <span className="flex items-center gap-2">
          {options.map((option) => (
            <Badge
              key={option.value}
              variant="outline"
              className={cn("px-2 py-0.5", statusFilterTones[option.value as InvitationStatus]?.badge)}
            >
              {option.label}
            </Badge>
          ))}
        </span>
      )
    },
    icon: <CircleDot />,
  },
]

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

/**
 * QA S6 (BUG-S6-004) — who an invitation is for.
 *
 * <p>{@link personInfo} resolves names from the agency roster, which by definition cannot hold an invitee: that is the
 * one person an invitation exists for. Every row therefore printed the raw user id ("ca039239-…") and the search box,
 * which reads this same label, matched nothing for their username. The server now names them on the row itself; the
 * roster is still consulted first so a member who was invited keeps their avatar.
 */
function inviteeInfo(
  invitation: WorkspaceInvitationResponse,
  membersById: Map<string, ProfileMemberResponse>
): PersonInfo {
  const member = membersById.get(invitation.invitedUserId)
  if (member) return { label: member.displayName || member.username, avatarUrl: member.avatarUrl ?? undefined }
  const named = invitation.invitedUserDisplayName || invitation.invitedUsername || invitation.invitedUserEmail
  return { label: named ?? "Someone outside this agency" }
}

function scopeLabel(invitation: WorkspaceInvitationResponse): string {
  return invitation.scope === "AGENCY" ? "Agency" : "This folder"
}

/** The folder's invitations and the agency's own, newest first: this page is where people look for who was invited. */
function mergeInvitations(
  folder: WorkspaceInvitationResponse[],
  agency: WorkspaceInvitationResponse[]
): WorkspaceInvitationResponse[] {
  return [...folder, ...agency].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

function RoleTag({ role }: { role: WorkspaceRole }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", rolePillStyles[role])}>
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
      <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
        <EllipsisVerticalIcon aria-hidden="true" />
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
  const canInviteToAgency = profile?.canInviteToAgency === true

  const [items, setItems] = useState<WorkspaceInvitationResponse[]>([])
  const [membersById, setMembersById] = useState<Map<string, ProfileMemberResponse>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([])
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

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
        const [historyRes, membersRes, agencyRes] = await Promise.all([
          getInvitationHistory(profile.id, workspaceId),
          getProfileMembers(profile.id),
          // An addition to the folder's list: when it can't be read, the folder's rows still show.
          profile.canInviteToAgency === true ? getAgencyInvitations(profile.id).catch(() => null) : null,
        ])
        if (cancelled) return
        setItems(mergeInvitations(historyRes.data, agencyRes?.data ?? []))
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

  const selectedStatuses = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "status")
    return (rule?.value as InvitationStatus[] | undefined) ?? []
  }, [filterQuery])

  const filteredItems = useMemo(() => {
    return items.filter((invitation) => {
      const matchesFilter =
        selectedStatuses.length === 0 || selectedStatuses.includes(invitation.status)
      const q = query.trim().toLowerCase()
      const invitee = inviteeInfo(invitation, membersById)
      const inviter = personInfo(invitation.invitedById, membersById)
      const matchesQuery =
        !q ||
        invitee.label.toLowerCase().includes(q) ||
        inviter.label.toLowerCase().includes(q) ||
        (invitation.invitedUsername?.toLowerCase().includes(q) ?? false) ||
        (invitation.invitedUserDisplayName?.toLowerCase().includes(q) ?? false) ||
        (invitation.invitedUserEmail?.toLowerCase().includes(q) ?? false)
      return matchesFilter && matchesQuery
    })
  }, [items, selectedStatuses, query, membersById])

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  const selectedIds = useMemo(() => Object.keys(rowSelection), [rowSelection])

  function clearSelection() {
    setRowSelection({})
  }

  function revokeRow(folderId: string, invitation: WorkspaceInvitationResponse) {
    return invitation.scope === "AGENCY" && profile
      ? revokeAgencyInvitation(profile.id, invitation.id)
      : revokeInvitation(folderId, invitation.id)
  }

  async function revokeOne(invitation: WorkspaceInvitationResponse) {
    if (!workspaceId) return
    try {
      await revokeRow(workspaceId, invitation)
      reloadInvitations()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke invite.")
    }
    setRowSelection((prev) => {
      const next = { ...prev }
      delete next[invitation.id]
      return next
    })
  }

  async function revokeSelected() {
    if (!workspaceId) return
    const targets = items.filter((i) => selectedIds.includes(i.id) && i.status === "PENDING")
    try {
      await Promise.all(targets.map((i) => revokeRow(workspaceId, i)))
      reloadInvitations()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke invites.")
    }
    clearSelection()
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, WorkspaceInvitationResponse>[]>(() => {
    const cols: ColumnDef<DataGridFeatures, WorkspaceInvitationResponse>[] = [
      {
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <DataGridTableRowSelect row={row} />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
        meta: { skeleton: <Skeleton className="size-4 rounded-sm" /> },
      },
      {
        accessorFn: (invitation) => inviteeInfo(invitation, membersById).label,
        id: "invitee",
        header: ({ column }) => <DataGridColumnHeader title="Invited user" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => {
          const invitation = row.original
          const invitee = inviteeInfo(invitation, membersById)
          return (
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Mail className="size-4" />
              </span>
              <div className="flex flex-col">
                <span className="font-medium text-foreground">{invitee.label}</span>
                <span className="text-xs text-muted-foreground">
                  {invitation.invitedUserEmail ??
                    (invitation.invitedUsername ? `@${invitation.invitedUsername}` : invitation.invitedUserId)}
                </span>
              </div>
            </div>
          )
        },
        size: 280,
        enableHiding: false,
        meta: {
          autoSize: true,
          skeleton: (
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex flex-col gap-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ),
        },
      },
      {
        accessorFn: (invitation) => ROLES.indexOf(invitation.role),
        id: "role",
        header: ({ column }) => <DataGridColumnHeader title="Role" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <RoleTag role={row.original.role} />
        ),
        size: 120,
        meta: { skeleton: <Skeleton className="h-6 w-16 rounded-full" /> },
      },
      {
        id: "inviter",
        header: "Invited by",
        enableSorting: false,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => {
          const inviter = personInfo(row.original.invitedById, membersById)
          return (
            <div className="flex items-center gap-2">
              <Avatar size="sm">
                <AvatarImage src={inviter.avatarUrl} alt={inviter.label} />
                <AvatarFallback>{getInitials(inviter.label)}</AvatarFallback>
              </Avatar>
              <span className="font-medium text-foreground">{inviter.label}</span>
            </div>
          )
        },
        size: 180,
        meta: {
          skeleton: (
            <div className="flex items-center gap-2">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-4 w-20" />
            </div>
          ),
        },
      },
      {
        accessorKey: "createdAt",
        id: "createdAt",
        header: ({ column }) => <DataGridColumnHeader title="Sent" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <span className="text-muted-foreground">{formatDateLabel(row.original.createdAt)}</span>
        ),
        size: 130,
        meta: { skeleton: <Skeleton className="h-4 w-20" /> },
      },
      {
        id: "expires",
        header: "Expires",
        enableSorting: false,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => {
          const invitation = row.original
          const expiry = formatExpiry(invitation.status, invitation.expiresAt, invitation.respondedAt)
          return <span className={expiresTextStyles[expiry.urgency]}>{expiry.label}</span>
        },
        size: 140,
        meta: { skeleton: <Skeleton className="h-4 w-16" /> },
      },
      {
        id: "status",
        header: "Status",
        enableSorting: false,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <StatusPill status={row.original.status} />
        ),
        size: 130,
        meta: { skeleton: <Skeleton className="h-6 w-20 rounded-full" /> },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <RowActions invitation={row.original} onRevoke={revokeOne} />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 50,
        meta: { skeleton: <Skeleton className="size-8 rounded-md" /> },
      },
    ]
    // Only someone who may invite into the agency sees rows other than this folder's, so only they need to tell them apart.
    if (canInviteToAgency) {
      cols.splice(2, 0, {
        accessorFn: (invitation) => scopeLabel(invitation),
        id: "scope",
        header: ({ column }) => <DataGridColumnHeader title="Scope" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, WorkspaceInvitationResponse> }) => (
          <span className="text-muted-foreground">{scopeLabel(row.original)}</span>
        ),
        size: 120,
        meta: { skeleton: <Skeleton className="h-4 w-16" /> },
      })
    }
    return cols
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membersById, canInviteToAgency])

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filteredItems,
    pageCount: Math.max(1, Math.ceil(filteredItems.length / pagination.pageSize)),
    getRowId: (row: WorkspaceInvitationResponse) => row.id,
    state: { pagination, sorting, rowSelection },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError)
    return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold text-foreground">Invitations</h1>
          <Badge variant="secondary" className="rounded-full px-2.5 py-1">
            {items.length} {items.length === 1 ? "invite" : "invites"}
          </Badge>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Badge variant="success-light" className="rounded-full px-2.5 py-1">
            {pendingCount} pending
          </Badge>
          <Badge variant="destructive-light" className="rounded-full px-2.5 py-1">
            {expiredCount} expired
          </Badge>
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <DataGrid
        table={table}
        recordCount={filteredItems.length}
        isLoading={loading}
        emptyMessage="No invitations match your search."
        tableLayout={{
          columnsPinnable: false,
          columnsResizable: true,
          columnsMovable: false,
          columnsVisibility: false,
          rowBorder: true,
        }}
      >
        <Frame stacked dense>
          <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <InputGroup className="bg-background h-8 w-56">
                <InputGroupAddon align="inline-start">
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search invites..."
                  value={query}
                  onChange={(e) => updateQuery(e.target.value)}
                />
                {query.length > 0 && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton aria-label="Clear search" title="Clear" onClick={() => updateQuery("")}>
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Filters
                fields={invitationFilterFields}
                query={filterQuery}
                onQueryChange={updateFilterQuery}
                showClear
              />
            </div>

            <InviteDialog
              workspaceId={workspaceId}
              agency={canInviteToAgency ? profile : null}
              onInvited={reloadInvitations}
            />
          </FrameHeader>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-semibold text-foreground">
                  {selectedIds.length} {selectedIds.length === 1 ? "invite" : "invites"} selected
                </p>
                <HelpTip
                  topic="revoking selected invitations"
                  content="Revoke the selected pending invitations in one step."
                />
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
                  <XIcon className="size-3.5" />
                  Clear
                </Button>
              </div>
            </div>
          )}

          <FramePanel className="border-t border-border p-0">
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </FramePanel>

          <FrameFooter className="border-t border-border py-2">
            <DataGridPagination sizes={[10, 25, 50]} />
          </FrameFooter>
        </Frame>
      </DataGrid>
    </div>
  )
}
