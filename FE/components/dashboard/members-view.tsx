"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type Row as TableRow,
  type SortingState,
} from "@tanstack/react-table"
import { EllipsisVerticalIcon, SearchIcon, Trash2, UserCog, UsersIcon, XIcon } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { canManageWorkspace } from "@/lib/access"
import {
  ApiError,
  changeMemberRole,
  getInvitationHistory,
  getProfileMembers,
  getWorkspaceMembers,
} from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceMemberResponse, WorkspaceRole } from "@/lib/api"
import { formatDateLabel, formatRole } from "@/lib/format-invitation"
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
} from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge } from "@/components/reui/badge"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterField, FilterOption, FilterQuery } from "@/components/reui/filters/filters-types"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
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
import RemoveMemberDialog from "@/components/dashboard/remove-member-dialog"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

const ROLES: WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER"]

interface MemberRow {
  id: string
  userId: string
  role: WorkspaceRole
  joinedAt: string
  username: string | null
  displayName: string | null
  avatarUrl: string | null
  assignedOnly: boolean
}

function rowName(row: MemberRow): string {
  return row.displayName || row.username || row.userId
}

// No `border` on any of these — one variant carrying a border while its
// siblings don't makes that pill render a couple pixels larger than the
// rest of the column, so all three stay border-free for even sizing.
export const rolePillStyles: Partial<Record<WorkspaceRole, string>> = {
  OWNER: "bg-amber-500/15 text-amber-800 dark:text-amber-400",
  ADMIN: "bg-violet-500/15 text-violet-700 dark:text-violet-400",
  MEMBER: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-400",
}

function RoleTag({ role }: { role: WorkspaceRole }) {
  const pill = rolePillStyles[role]
  if (pill) {
    return (
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", pill)}>
        {formatRole(role)}
      </span>
    )
  }
  return <span className="text-sm text-muted-foreground">{formatRole(role)}</span>
}

/** An Editor who came in through a task assignment rather than an invite to this folder. */
function AssignedOnlyTag() {
  return (
    <span className="inline-flex items-center gap-1">
      <Badge variant="outline" className="rounded-full px-2 py-0.5">
        Assigned tasks only
      </Badge>
      <HelpTip
        topic="Assigned tasks only"
        content="They joined when a task here was assigned to them, so they see only the tasks assigned to them in this folder. Inviting them to this folder makes them a full member."
      />
    </span>
  )
}

// Same three hues as `rolePillStyles`, restyled as bordered badges for the
// filter chip — the tint alone reads too quiet against a chip's own border.
const roleFilterTones: Record<WorkspaceRole, { dot: string; badge: string }> = {
  OWNER: {
    dot: "bg-amber-500",
    badge:
      "border-amber-500/20 bg-amber-500/10 text-amber-800 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  },
  ADMIN: {
    dot: "bg-violet-500",
    badge:
      "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/15 dark:text-violet-300",
  },
  MEMBER: {
    dot: "bg-emerald-500",
    badge:
      "border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
}

function RoleSwatch({ role }: { role: WorkspaceRole }) {
  return <span className={cn("size-2.5 shrink-0 rounded-full", roleFilterTones[role].dot)} />
}

const roleFilterOptions: FilterOption[] = ROLES.map((role) => ({
  value: role,
  label: formatRole(role),
  icon: <RoleSwatch role={role} />,
}))

const memberFilterFields: FilterField[] = [
  {
    id: "role",
    label: "Role",
    type: "multiselect",
    defaultOperator: "is_any_of",
    options: roleFilterOptions,
    searchable: false,
    renderValue: ({ options }) => {
      if (options.length === 0) return <>any role</>
      return (
        <span className="flex items-center gap-2">
          {options.map((option) => (
            <Badge
              key={option.value}
              variant="outline"
              className={cn("px-2 py-0.5", roleFilterTones[option.value as WorkspaceRole]?.badge)}
            >
              {option.label}
            </Badge>
          ))}
        </span>
      )
    },
    icon: <UserCog />,
  },
]

function RowActions({
  row,
  onChangeRole,
  onRemove,
}: {
  row: MemberRow
  onChangeRole: (userId: string, role: WorkspaceRole) => void
  onRemove: (userId: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}>
        <EllipsisVerticalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Change role</DropdownMenuLabel>
          {ROLES.filter((r) => r !== row.role).map((r) => (
            <DropdownMenuItem key={r} onClick={() => onChangeRole(row.userId, r)}>
              <UserCog aria-hidden="true" />
              Make {formatRole(r)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => onRemove(row.userId)}>
          <Trash2 aria-hidden="true" />
          Remove member
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function MembersView() {
  const {
    profile,
    workspaces,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const canManageMembers = canManageWorkspace(workspaceRole)
  // Round C: Remove member asks first, with the member's unpaid pay (RemoveMemberDialog).
  const [removingUserId, setRemovingUserId] = useState<string | null>(null)

  const [rows, setRows] = useState<MemberRow[]>([])
  const [pendingInviteCount, setPendingInviteCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([])

  const [reloadToken, setReloadToken] = useState(0)
  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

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
        const [workspaceMembersRes, profileMembersRes] = await Promise.all([
          getWorkspaceMembers(workspaceId),
          getProfileMembers(profile.id),
        ])
        if (cancelled) return
        const profileById = new Map<string, ProfileMemberResponse>(
          profileMembersRes.data.map((m) => [m.userId, m])
        )
        const merged: MemberRow[] = workspaceMembersRes.data.map((m: WorkspaceMemberResponse) => {
          const info = profileById.get(m.userId)
          return {
            id: m.id,
            userId: m.userId,
            role: m.role,
            joinedAt: m.joinedAt,
            username: info?.username ?? null,
            displayName: info?.displayName ?? null,
            avatarUrl: info?.avatarUrl ?? null,
            assignedOnly: m.assignedOnly === true,
          }
        })
        setRows(merged)

        try {
          const pendingRes = await getInvitationHistory(profile.id, workspaceId, "PENDING")
          if (cancelled) return
          setPendingInviteCount(pendingRes.data.length)
        } catch {
          if (!cancelled) setPendingInviteCount(0)
        }
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load members.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [profile, workspaceId, workspaceLoading, reloadToken])

  const selectedRoles = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "role")
    return (rule?.value as WorkspaceRole[] | undefined) ?? []
  }, [filterQuery])

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((row) => {
      const matchesSearch =
        !q || rowName(row).toLowerCase().includes(q) || (row.username ?? "").toLowerCase().includes(q)
      const matchesRole = selectedRoles.length === 0 || selectedRoles.includes(row.role)
      return matchesSearch && matchesRole
    })
  }, [rows, query, selectedRoles])

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  async function changeRoleOne(userId: string, role: WorkspaceRole) {
    if (!workspaceId) return
    try {
      await changeMemberRole(workspaceId, userId, { role })
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to change role.")
    }
  }

  // The confirm dialog does the removal (after the unpaid-pay pre-check); a state setter, so the memoised row actions
  // never hold a stale workspace.
  function removeOne(userId: string) {
    setRemovingUserId(userId)
  }

  function handleRemoved() {
    reload()
  }

  const removingRow = removingUserId ? rows.find((row) => row.userId === removingUserId) : undefined

  const columns = useMemo<ColumnDef<DataGridFeatures, MemberRow>[]>(() => {
    const cols: ColumnDef<DataGridFeatures, MemberRow>[] = []

    // QA S6 (BUG-S6-001): no select column here. Managers used to get one, with the selection state wired all the way
    // into the table — but nothing ever read it: no action bar, no button, so ticking rows did nothing at all. The
    // Invitations page is the same grid WITH the other half ("N invites selected" + Revoke); this one only had the
    // checkboxes. Both actions a member row offers are poor fits for a bulk version — removing people multiplies the
    // unpaid-pay warning in `RemoveMemberDialog`, and changing roles in bulk is a permissions decision — so the column
    // comes out rather than being wired to one. Add it back together with the action it is for, not before.

    cols.push(
      {
        accessorFn: (row) => rowName(row),
        id: "name",
        header: ({ column }) => <DataGridColumnHeader title="Member" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, MemberRow> }) => (
          <div className="flex items-center gap-2.5">
            <Avatar>
              <AvatarImage src={row.original.avatarUrl ?? undefined} alt={rowName(row.original)} />
              <AvatarFallback className="text-xs">{getInitials(rowName(row.original))}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col">
              <span className="font-medium text-foreground">{rowName(row.original)}</span>
              {row.original.username && (
                <span className="text-xs text-muted-foreground">@{row.original.username}</span>
              )}
            </div>
          </div>
        ),
        size: 280,
        enableHiding: false,
        meta: {
          autoSize: true,
          skeleton: (
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-9 rounded-full" />
              <div className="flex flex-col gap-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ),
        },
      },
      {
        accessorFn: (row) => ROLES.indexOf(row.role),
        id: "role",
        header: ({ column }) => <DataGridColumnHeader title="Role" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, MemberRow> }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <RoleTag role={row.original.role} />
            {row.original.assignedOnly && row.original.role === "MEMBER" && <AssignedOnlyTag />}
          </div>
        ),
        size: 260,
        meta: { skeleton: <Skeleton className="h-6 w-20 rounded-full" /> },
      },
      {
        accessorKey: "joinedAt",
        id: "joinedAt",
        header: ({ column }) => <DataGridColumnHeader title="Joined" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, MemberRow> }) => (
          <span className="text-muted-foreground">{formatDateLabel(row.original.joinedAt)}</span>
        ),
        size: 140,
        meta: { skeleton: <Skeleton className="h-4 w-20" /> },
      }
    )

    if (canManageMembers) {
      cols.push({
        id: "actions",
        header: "",
        cell: ({ row }: { row: TableRow<DataGridFeatures, MemberRow> }) => (
          <RowActions row={row.original} onChangeRole={changeRoleOne} onRemove={removeOne} />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 50,
        meta: { skeleton: <Skeleton className="size-8 rounded-md" /> },
      })
    }

    return cols
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManageMembers])

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filteredRows,
    pageCount: Math.max(1, Math.ceil(filteredRows.length / pagination.pageSize)),
    getRowId: (row: MemberRow) => row.userId,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError)
    return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  if (!loading && !error && rows.length === 0) {
    return (
      <div className="flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center gap-1.5">
              <CardTitle>Members</CardTitle>
              <HelpTip topic="Members" content="Who is in this folder, and their roles." />
            </div>
          </CardHeader>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>No members yet</EmptyTitle>
                <EmptyDescription>Invite people to work in this folder.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <InviteDialog
                  workspaceId={workspaceId}
                  agency={profile.canInviteToAgency ? profile : null}
                  onInvited={reload}
                />
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold text-foreground">Members</h1>
          <Badge variant="secondary" className="rounded-full px-2.5 py-1">
            {rows.length} {rows.length === 1 ? "member" : "members"}
          </Badge>
        </div>
        {pendingInviteCount > 0 && (
          <p className="mt-1 text-sm text-muted-foreground">{pendingInviteCount} pending invites</p>
        )}
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <DataGrid
        table={table}
        recordCount={filteredRows.length}
        isLoading={loading}
        emptyMessage="No members match your search."
        tableLayout={{
          columnsPinnable: false,
          columnsResizable: true,
          columnsMovable: false,
          columnsVisibility: false,
          rowBorder: true,
        }}
      >
        <Frame stacked dense>
          <FrameHeader className="flex flex-row flex-wrap items-center gap-3">
            <InputGroup className="bg-background h-8 w-56">
              <InputGroupAddon align="inline-start">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search members..."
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
              fields={memberFilterFields}
              query={filterQuery}
              onQueryChange={updateFilterQuery}
              showClear
            />
          </FrameHeader>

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

      <RemoveMemberDialog
        workspaceId={workspaceId}
        workspaceName={workspaces.find((w) => w.id === workspaceId)?.name ?? "this folder"}
        member={removingRow ? { userId: removingRow.userId, name: rowName(removingRow) } : null}
        onOpenChange={(open) => !open && setRemovingUserId(null)}
        onRemoved={handleRemoved}
      />

      {pendingInviteCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {pendingInviteCount} invited {pendingInviteCount === 1 ? "person hasn't" : "people haven't"}{" "}
          accepted yet &mdash; see the full list on the{" "}
          <a href="/dashboard/invitations" className="underline underline-offset-2 hover:text-foreground">
            Invitations
          </a>{" "}
          page.
        </p>
      )}
    </div>
  )
}
