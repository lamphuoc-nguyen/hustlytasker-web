"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { withFolderScope } from "@/lib/folder-navigation"
import type { DragEndEvent } from "@dnd-kit/core"
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  ListChecks,
  MoreHorizontal,
  RotateCcw,
} from "lucide-react"

import { ApiError, setClientStage } from "@/lib/api"
import type { ProjectStage, TaskListItemResponse } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { memberDisplayName } from "@/lib/hooks/use-workspace-members"
import { taskColumnOf } from "@/lib/task-status"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { projectRows, type ProjectRow } from "@/components/dashboard/projects-overview"
import { ToolbarSearch } from "@/components/dashboard/task-toolbar"

const STAGES: { key: ProjectStage; title: string; dot: string; line: string; group: "production" | "archive" }[] = [
  { key: "IN_PROGRESS", title: "In Progress", dot: "bg-blue-500", line: "border-b-blue-500", group: "production" },
  { key: "IN_REVISIONS", title: "In Revisions", dot: "bg-orange-500", line: "border-b-orange-500", group: "production" },
  {
    key: "CLIENT_APPROVAL",
    title: "Client Approval",
    dot: "bg-amber-500",
    line: "border-b-amber-500",
    group: "production",
  },
  { key: "DONE", title: "Done", dot: "bg-emerald-500", line: "border-b-emerald-500", group: "production" },
  { key: "ARCHIVED", title: "Archived", dot: "bg-slate-400", line: "border-b-slate-400/70", group: "archive" },
]
const TITLES = Object.fromEntries(STAGES.map((s) => [s.key, s.title])) as Record<ProjectStage, string>

type SortKey = "activity" | "name"
const SORT_LABELS: Record<SortKey, string> = { activity: "Latest activity", name: "Name" }

const dayFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

interface ProjectCardData {
  row: ProjectRow
  stage: ProjectStage
  /** The stage was set by hand (not read from the tasks). */
  pinned: boolean
  tasks: TaskListItemResponse[]
  done: number
  lastActivity: string | null
  people: WorkspaceMemberRow[]
}

/** "12:DONE,7:IN_PROGRESS" → the board's columns of project ids, in that order. */
function columnsOf(layoutKey: string): Record<string, string[]> {
  const columns: Record<string, string[]> = Object.fromEntries(STAGES.map((s) => [s.key, []]))
  for (const entry of layoutKey ? layoutKey.split(",") : []) {
    const [id, stage] = entry.split(":")
    columns[stage].push(id)
  }
  return columns
}

/**
 * Where a project stands when nobody has set it: done once every task is approved, with the client while any task
 * is, in revisions while any task is, and in progress otherwise (an empty project included).
 */
function stageFromTasks(tasks: TaskListItemResponse[]): ProjectStage {
  const columns = tasks.map((t) => taskColumnOf(t.status))
  if (columns.length > 0 && columns.every((c) => c === "approved" || c === "posted")) return "DONE"
  if (columns.includes("client")) return "CLIENT_APPROVAL"
  if (columns.includes("revisions")) return "IN_REVISIONS"
  return "IN_PROGRESS"
}

/**
 * Global View's "Project Level View", as on the reference: every project as a card on a board by where it stands —
 * In Progress, In Revisions, Client Approval, Done, and an Archive. Admins drag a card (or use its menu) to set the
 * stage; until someone does, it follows the project's tasks.
 */
export default function ProjectLevelBoard({
  workspaceId,
  tasks,
  members,
  canEdit,
}: {
  workspaceId: string
  tasks: TaskListItemResponse[]
  members: WorkspaceMemberRow[]
  canEdit: boolean
}) {
  const { roots, foldersByClient, loading, applyUpdate } = useClientTree()
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<SortKey>("activity")
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])

  const cards = useMemo(() => {
    const byClient = new Map<number, TaskListItemResponse[]>()
    for (const task of tasks) {
      if (task.clientId == null) continue
      const list = byClient.get(task.clientId) ?? []
      list.push(task)
      byClient.set(task.clientId, list)
    }
    return projectRows(roots, foldersByClient).map((row): ProjectCardData => {
      const own = byClient.get(row.id) ?? []
      const people = [...new Set(own.map((t) => t.assigneeId).filter((id): id is string => !!id))]
        .map((id) => membersById.get(id))
        .filter((m): m is WorkspaceMemberRow => !!m)
      return {
        row,
        stage: row.stage ?? stageFromTasks(own),
        pinned: row.stage != null,
        tasks: own,
        done: own.filter((t) => taskColumnOf(t.status) === "approved").length,
        lastActivity: own.reduce<string | null>((latest, t) => (!latest || t.updatedAt > latest ? t.updatedAt : latest), null),
        people,
      }
    })
  }, [roots, foldersByClient, tasks, membersById])

  const needle = query.trim().toLowerCase()
  const visible = cards
    .filter((c) => !needle || c.row.name.toLowerCase().includes(needle) || c.row.brand.toLowerCase().includes(needle))
    .sort((a, b) =>
      sort === "name" ? a.row.name.localeCompare(b.row.name) : (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "")
    )
  const byId = new Map(visible.map((c) => [String(c.row.id), c]))

  // The board's own copy of which card is in which column, for the drag's mid-move visuals; re-synced from the
  // cards whenever they change (adjusted during render, not in an effect).
  const layoutKey = visible.map((c) => `${c.row.id}:${c.stage}`).join(",")
  const source = columnsOf(layoutKey)
  const [columns, setColumns] = useState(source)
  const [syncedKey, setSyncedKey] = useState(layoutKey)
  if (layoutKey !== syncedKey) {
    setSyncedKey(layoutKey)
    setColumns(source)
  }

  async function move(card: ProjectCardData, stage: ProjectStage | null) {
    try {
      const { data } = await setClientStage(workspaceId, card.row.id, stage)
      applyUpdate(data)
    } catch (err) {
      setColumns(source)
      toast.add({
        type: "error",
        title: "Couldn't move the project",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const id = String(event.active.id)
    const card = byId.get(id)
    const to = Object.keys(columns).find((key) => columns[key].includes(id)) as ProjectStage | undefined
    if (!card || !to || to === card.stage) {
      setColumns(source)
      return
    }
    void move(card, to)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <ArrowUpDown className="size-3.5" />
            {SORT_LABELS[sort]}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <DropdownMenuItem key={key} onClick={() => setSort(key)}>
                {SORT_LABELS[key]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <ToolbarSearch value={query} onChange={setQuery} />
        <p className="ml-auto text-xs text-muted-foreground">
          {canEdit ? "Drag a project to set where it stands. " : ""}Until then it follows its tasks.
        </p>
      </div>

      {loading && cards.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading projects...</p>
      ) : (
        <Kanban
          value={columns}
          onValueChange={setColumns}
          getItemValue={(id) => id}
          onDragEnd={handleDragEnd}
          disabled={!canEdit}
        >
          <KanbanBoard className="flex items-start gap-3 overflow-x-auto pb-3">
            {STAGES.map((stage, i) => (
              <div key={stage.key} className="flex shrink-0 flex-col gap-1.5">
                {/* The group label over its first column: IN PRODUCTION, then ARCHIVE. */}
                <p className="h-4 px-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {i === 0 ? "In production" : stage.group === "archive" ? "Archive" : ""}
                </p>
                <KanbanColumn
                  value={stage.key}
                  locked
                  className="flex max-h-[calc(100dvh-18rem)] min-h-32 w-[272px] flex-col rounded-xl bg-muted/60 p-2.5"
                >
                  <div className={cn("mb-2.5 flex items-center gap-2 border-b-2 px-1 pb-2", stage.line)}>
                    <span className={cn("size-2 rounded-full", stage.dot)} aria-hidden="true" />
                    <span className="flex-1 text-sm font-semibold">{stage.title}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {columns[stage.key]?.length ?? 0}
                    </span>
                  </div>
                  <KanbanColumnContent value={stage.key} className="min-h-0 flex-1 gap-2.5 overflow-y-auto p-0.5">
                    {(columns[stage.key] ?? []).map((id) => {
                      const card = byId.get(id)
                      if (!card) return null
                      return (
                        <KanbanItem key={id} value={id}>
                          <KanbanItemHandle>
                            <ProjectCard
                            workspaceId={workspaceId}
                              card={card}
                              folders={foldersByClient.get(card.row.id) ?? []}
                              canEdit={canEdit}
                              onMove={(next) => void move(card, next)}
                            />
                          </KanbanItemHandle>
                        </KanbanItem>
                      )
                    })}
                    {(columns[stage.key]?.length ?? 0) === 0 && (
                      <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                        Nothing here yet
                      </p>
                    )}
                  </KanbanColumnContent>
                </KanbanColumn>
              </div>
            ))}
          </KanbanBoard>
          <KanbanOverlay>
            {({ value, variant }) => {
              if (variant !== "item") return null
              const card = byId.get(String(value))
              return card ? <ProjectCard workspaceId={workspaceId} card={card} folders={[]} canEdit={false} onMove={() => {}} /> : null
            }}
          </KanbanOverlay>
        </Kanban>
      )}
    </div>
  )
}

function ProjectCard({
  workspaceId,
  card,
  folders,
  canEdit,
  onMove,
}: {
  workspaceId: string
  card: ProjectCardData
  folders: { id: string; name: string }[]
  canEdit: boolean
  onMove: (stage: ProjectStage | null) => void
}) {
  const [foldersOpen, setFoldersOpen] = useState(false)
  const { row, tasks, done, people } = card
  const deadline = row.endDate
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex min-w-0 items-center gap-2">
        <Link href={withFolderScope(`/dashboard/projects/${row.id}`, workspaceId)} className="flex min-w-0 flex-1 items-center gap-2 hover:underline">
          <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate text-sm font-semibold">{row.name}</span>
        </Link>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Move ${row.name}`} />}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {STAGES.map((s) => (
                <DropdownMenuItem key={s.key} onClick={() => onMove(s.key)}>
                  <span className={cn("size-2 rounded-full", s.dot)} aria-hidden="true" />
                  Move to {s.title}
                  {card.stage === s.key && <Check className="ml-auto size-3.5" aria-hidden="true" />}
                </DropdownMenuItem>
              ))}
              {card.pinned && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onMove(null)}>
                    <RotateCcw aria-hidden="true" />
                    Follow its tasks again
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <LetterAvatar label={row.brand} className="size-4 text-[9px]" />
        <span className="truncate">{row.brand}</span>
        {!card.pinned && (
          <span className="ml-auto shrink-0 text-[10px]" title="Not set by hand — follows the project's tasks">
            auto
          </span>
        )}
      </span>
      {deadline && (
        <p className="text-xs text-muted-foreground">
          Deadline{" "}
          <span className="font-medium text-foreground">{dayFormatter.format(new Date(`${deadline}T00:00:00`))}</span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-xs tabular-nums"
          title={`${done} of ${tasks.length} tasks approved`}
        >
          <ListChecks className="size-3.5" aria-hidden="true" />
          {done}/{tasks.length}
        </span>
        <Link
          href={withFolderScope(`/dashboard/projects/${row.id}`, workspaceId)}
          className="flex h-6 items-center gap-1 rounded-md border border-border px-1.5 text-xs hover:bg-muted"
        >
          <FileText className="size-3.5" aria-hidden="true" />
          Brief
        </Link>
        {people.length > 0 && (
          <span className="ml-auto flex -space-x-1.5" title={people.map(memberDisplayName).join(", ")}>
            {people.slice(0, 3).map((m) => (
              <Avatar key={m.userId} className="size-6 ring-2 ring-card">
                <AvatarImage src={m.avatarUrl ?? undefined} alt="" />
                <AvatarFallback className="bg-secondary text-[9px] font-semibold text-secondary-foreground">
                  {getInitials(memberDisplayName(m))}
                </AvatarFallback>
              </Avatar>
            ))}
          </span>
        )}
      </div>
      {folders.length > 0 && (
        <div className="border-t border-border pt-1.5">
          <button
            type="button"
            aria-expanded={foldersOpen}
            onClick={() => setFoldersOpen((open) => !open)}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {foldersOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            {foldersOpen ? "Hide" : "Show"} sub-folders ({folders.length})
          </button>
          {foldersOpen && (
            <ul className="mt-1 flex flex-col gap-0.5 pl-4">
              {folders.map((f) => (
                <li key={f.id}>
                  <Link
                    href={withFolderScope(`/dashboard/projects/${row.id}?view=folders&folder=${encodeURIComponent(f.id)}`, workspaceId)}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Folder className="size-3" aria-hidden="true" />
                    {f.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  )
}

export { TITLES as PROJECT_STAGE_TITLES }
