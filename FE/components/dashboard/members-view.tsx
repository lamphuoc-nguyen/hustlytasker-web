"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Filter,
  MoreHorizontal,
  Settings2,
  Trash2,
  User,
  UserCog,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { canManageWorkspace } from "@/lib/access"
import {
  ApiError,
  changeMemberRole,
  getInvitationHistory,
  getProfileMembers,
  getWorkspaceMembers,
  removeMember,
} from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceMemberResponse, WorkspaceRole } from "@/lib/api"
import { formatDateLabel, formatRole } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FormAlert } from "@/components/ui/form-alert"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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

const ROLES: WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER"]
const ROWS_PER_PAGE_OPTIONS = ["10", "25", "50"] as const

type SortField = "name" | "role" | "joinedAt"
type SortDir = "asc" | "desc"

interface Row {
  id: string
  userId: string
  role: WorkspaceRole
  joinedAt: string
  username: string | null
  displayName: string | null
  avatarUrl: string | null
}

function rowName(row: Row): string {
  return row.displayName || row.username || row.userId
}

const rolePillStyles: Partial<Record<WorkspaceRole, string>> = {
  ADMIN: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
}

function RoleTag({ role }: { role: WorkspaceRole }) {
  if (role === "OWNER") {
    return (
      <span className="inline-flex items-center rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-foreground">
        Owner
      </span>
    )
  }
  const pill = rolePillStyles[role]
  if (pill) {
    return (
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", pill)}>
        {formatRole(role)}
      </span>
    )
  }
  return <span className="text-sm text-foreground">{formatRole(role)}</span>
}

function SortableHeader({
  label,
  field,
  sortField,
  sortDir,
  onSort,
}: {
  label: string
  field: SortField
  sortField: SortField | null
  sortDir: SortDir
  onSort: (field: SortField) => void
}) {
  const active = sortField === field
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {label}
      {active ? (
        sortDir === "asc" ? (
          <ArrowUp className="size-3.5" />
        ) : (
          <ArrowDown className="size-3.5" />
        )
      ) : (
        <ChevronsUpDown className="size-3.5 text-muted-foreground/40" />
      )}
    </button>
  )
}

function RowActions({
  row,
  onChangeRole,
  onRemove,
}: {
  row: Row
  onChangeRole: (userId: string, role: WorkspaceRole) => void
  onRemove: (userId: string) => void
}) {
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
      <DropdownMenuContent align="end" className="w-48">
        {ROLES.filter((r) => r !== row.role).map((r) => (
          <DropdownMenuItem key={r} onClick={() => onChangeRole(row.userId, r)}>
            <UserCog aria-hidden="true" />
            Make {formatRole(r)}
          </DropdownMenuItem>
        ))}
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
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const canManageMembers = canManageWorkspace(workspaceRole)

  const [rows, setRows] = useState<Row[]>([])
  const [pendingInviteCount, setPendingInviteCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [roleFilter, setRoleFilter] = useState<WorkspaceRole | "ALL">("ALL")
  const [query, setQuery] = useState("")
  const [rowsPerPage, setRowsPerPage] = useState<(typeof ROWS_PER_PAGE_OPTIONS)[number]>("10")
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sortField, setSortField] = useState<SortField | null>(null)
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [bulkRole, setBulkRole] = useState<WorkspaceRole>("MEMBER")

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
        const merged: Row[] = workspaceMembersRes.data.map((m: WorkspaceMemberResponse) => {
          const info = profileById.get(m.userId)
          return {
            id: m.id,
            userId: m.userId,
            role: m.role,
            joinedAt: m.joinedAt,
            username: info?.username ?? null,
            displayName: info?.displayName ?? null,
            avatarUrl: info?.avatarUrl ?? null,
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

  const filtered = useMemo(() => {
    let result = rows.filter((row) => {
      const matchesRole = roleFilter === "ALL" || row.role === roleFilter
      const q = query.trim().toLowerCase()
      const matchesQuery =
        !q ||
        rowName(row).toLowerCase().includes(q) ||
        (row.username ?? "").toLowerCase().includes(q)
      return matchesRole && matchesQuery
    })

    if (sortField) {
      result = [...result].sort((a, b) => {
        let cmp = 0
        switch (sortField) {
          case "name":
            cmp = rowName(a).localeCompare(rowName(b))
            break
          case "role":
            cmp = ROLES.indexOf(a.role) - ROLES.indexOf(b.role)
            break
          case "joinedAt":
            cmp = new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime()
            break
        }
        return sortDir === "asc" ? cmp : -cmp
      })
    }

    return result
  }, [rows, roleFilter, query, sortField, sortDir])

  const perPage = Number(rowsPerPage)
  const pageCount = Math.max(1, Math.ceil(filtered.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const startIndex = filtered.length === 0 ? 0 : (currentPage - 1) * perPage + 1
  const endIndex = Math.min(currentPage * perPage, filtered.length)
  const pageRows = filtered.slice((currentPage - 1) * perPage, currentPage * perPage)

  function goToPage(p: number) {
    setPage(Math.min(Math.max(p, 1), pageCount))
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortField(field)
      setSortDir("asc")
    }
  }

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allRowsSelected = pageRows.length > 0 && pageRows.every((r) => selected.has(r.userId))

  function toggleAllRows() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allRowsSelected) {
        pageRows.forEach((r) => next.delete(r.userId))
      } else {
        pageRows.forEach((r) => next.add(r.userId))
      }
      return next
    })
  }

  function clearSelection() {
    setSelected(new Set())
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

  async function removeOne(userId: string) {
    if (!workspaceId) return
    try {
      await removeMember(workspaceId, userId)
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove member.")
    }
    setSelected((prev) => {
      const next = new Set(prev)
      next.delete(userId)
      return next
    })
  }

  async function applyBulkRole() {
    if (!workspaceId) return
    const targets = rows.filter((r) => selected.has(r.userId) && r.role !== bulkRole)
    try {
      await Promise.all(targets.map((r) => changeMemberRole(workspaceId, r.userId, { role: bulkRole })))
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to change roles.")
    }
    clearSelection()
  }

  async function removeSelected() {
    if (!workspaceId) return
    const targets = rows.filter((r) => selected.has(r.userId))
    try {
      await Promise.all(targets.map((r) => removeMember(workspaceId, r.userId)))
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove members.")
    }
    clearSelection()
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError)
    return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">Members</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {rows.length} {rows.length === 1 ? "member" : "members"}
            {pendingInviteCount > 0 && (
              <> &bull; {pendingInviteCount} pending invites</>
            )}
          </p>
        </div>
        {canManageMembers && <InviteDialog workspaceId={workspaceId} onInvited={reload} />}
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <User className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
            placeholder="Search members..."
            className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <BadgeCheck className="size-3.5" />
            {roleFilter === "ALL" ? "All roles" : formatRole(roleFilter)}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-40">
            <DropdownMenuCheckboxItem
              checked={roleFilter === "ALL"}
              onCheckedChange={() => {
                setRoleFilter("ALL")
                setPage(1)
              }}
            >
              All roles
            </DropdownMenuCheckboxItem>
            {ROLES.map((r) => (
              <DropdownMenuCheckboxItem
                key={r}
                checked={roleFilter === r}
                onCheckedChange={() => {
                  setRoleFilter(r)
                  setPage(1)
                }}
              >
                {formatRole(r)}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setRoleFilter("ALL")
              setQuery("")
              setSortField(null)
              setPage(1)
            }}
          >
            <Filter className="size-3.5" />
            Clear
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled>
            <Settings2 className="size-3.5" />
            View settings
          </Button>
        </div>
      </div>

      {canManageMembers && selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {selected.size} {selected.size === 1 ? "member" : "members"} selected
            </p>
            <p className="text-xs text-muted-foreground">
              Change role or remove the selected members in one step.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={bulkRole} onValueChange={(v) => setBulkRole(v as WorkspaceRole)}>
              <SelectTrigger className="h-8 w-32 justify-between rounded-lg border-border px-2.5 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((role) => (
                  <SelectItem key={role} value={role}>
                    {formatRole(role)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={applyBulkRole}>
              <UserCog className="size-3.5" />
              Change role
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={removeSelected}
            >
              <Trash2 className="size-3.5" />
              Remove
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {canManageMembers && (
                  <th className="w-10 px-5 py-3">
                    <Checkbox
                      checked={allRowsSelected}
                      onCheckedChange={toggleAllRows}
                      aria-label="Select all members on this page"
                    />
                  </th>
                )}
                <th className="px-2 py-3">
                  <SortableHeader
                    label="Member"
                    field="name"
                    sortField={sortField}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader
                    label="Role"
                    field="role"
                    sortField={sortField}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </th>
                <th className="px-5 py-3">
                  <SortableHeader
                    label="Joined"
                    field="joinedAt"
                    sortField={sortField}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </th>
                {canManageMembers && <th className="w-10 px-5 py-3" />}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={canManageMembers ? 5 : 3}
                    className="px-5 py-10 text-center text-sm text-muted-foreground"
                  >
                    Loading members...
                  </td>
                </tr>
              ) : (
                <>
                  {pageRows.map((row, i) => (
                    <tr
                      key={row.id}
                      className={cn(
                        "border-b border-border last:border-0",
                        i % 2 === 1 && "bg-muted/30"
                      )}
                    >
                      {canManageMembers && (
                        <td className="px-5 py-3">
                          <Checkbox
                            checked={selected.has(row.userId)}
                            onCheckedChange={() => toggleRow(row.userId)}
                            aria-label={`Select ${rowName(row)}`}
                          />
                        </td>
                      )}
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar>
                            <AvatarImage src={row.avatarUrl ?? undefined} alt={rowName(row)} />
                            <AvatarFallback className="text-xs">
                              {getInitials(rowName(row))}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            <span className="font-medium text-foreground">{rowName(row)}</span>
                            {row.username && (
                              <span className="text-xs text-muted-foreground">
                                @{row.username}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <RoleTag role={row.role} />
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {formatDateLabel(row.joinedAt)}
                      </td>
                      {canManageMembers && (
                        <td className="px-5 py-3 text-right">
                          <RowActions row={row} onChangeRole={changeRoleOne} onRemove={removeOne} />
                        </td>
                      )}
                    </tr>
                  ))}

                  {pageRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={canManageMembers ? 5 : 3}
                        className="px-5 py-10 text-center text-sm text-muted-foreground"
                      >
                        No members match your search.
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
