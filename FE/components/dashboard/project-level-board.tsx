"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowUpDown, ChevronDown, ChevronRight, FileText, Folder, FolderOpen, ListChecks } from "lucide-react"

import type { TaskListItemResponse } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { memberDisplayName } from "@/lib/hooks/use-workspace-members"
import { taskColumnOf } from "@/lib/task-status"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { projectRows, type ProjectRow } from "@/components/dashboard/projects-overview"
import { ToolbarSearch } from "@/components/dashboard/task-toolbar"

type ProjectStage = "inProgress" | "revisions" | "client" | "done"

const STAGES: { key: ProjectStage; title: string; dot: string; line: string }[] = [
  { key: "inProgress", title: "In Progress", dot: "bg-blue-500", line: "border-b-blue-500" },
  { key: "revisions", title: "In Revisions", dot: "bg-orange-500", line: "border-b-orange-500" },
  { key: "client", title: "Client Approval", dot: "bg-amber-500", line: "border-b-amber-500" },
  { key: "done", title: "Done", dot: "bg-emerald-500", line: "border-b-emerald-500" },
]

type SortKey = "activity" | "name"
const SORT_LABELS: Record<SortKey, string> = { activity: "Latest activity", name: "Name" }

const dayFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

interface ProjectCardData {
  row: ProjectRow
  stage: ProjectStage
  tasks: TaskListItemResponse[]
  done: number
  lastActivity: string | null
  people: WorkspaceMemberRow[]
}

/**
 * Where a project stands, read from its tasks — Velox keeps no status on a project itself: done once every task is
 * approved, with the client while any task is, in revisions while any task is, and in progress otherwise (an empty
 * project included).
 */
function stageOf(tasks: TaskListItemResponse[]): ProjectStage {
  const columns = tasks.map((t) => taskColumnOf(t.status))
  if (columns.length > 0 && columns.every((c) => c === "approved" || c === "posted")) return "done"
  if (columns.includes("client")) return "client"
  if (columns.includes("revisions")) return "revisions"
  return "inProgress"
}

/**
 * Global View's "Project Level View", as on the reference: every project as a card on a board by where it stands —
 * In Progress, In Revisions, Client Approval, Done — with its brand, task count, deadline, brief and the people on it.
 */
export default function ProjectLevelBoard({
  tasks,
  members,
}: {
  tasks: TaskListItemResponse[]
  members: WorkspaceMemberRow[]
}) {
  const { roots, foldersByClient, loading } = useClientTree()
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
        stage: stageOf(own),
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
      sort === "name"
        ? a.row.name.localeCompare(b.row.name)
        : (b.lastActivity ?? "").localeCompare(a.lastActivity ?? "")
    )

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
          Where each project stands, from its tasks. Up to the first 200 tasks are counted.
        </p>
      </div>

      <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">In production</p>
      {loading && cards.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading projects...</p>
      ) : (
        <div className="flex items-start gap-3 overflow-x-auto pb-3">
          {STAGES.map((stage) => {
            const inStage = visible.filter((c) => c.stage === stage.key)
            return (
              <section
                key={stage.key}
                aria-label={stage.title}
                className="flex max-h-[calc(100dvh-18rem)] w-[272px] shrink-0 flex-col rounded-xl bg-muted/60 p-2.5"
              >
                <div className={cn("mb-2.5 flex items-center gap-2 border-b-2 px-1 pb-2", stage.line)}>
                  <span className={cn("size-2 rounded-full", stage.dot)} aria-hidden="true" />
                  <span className="flex-1 text-sm font-semibold">{stage.title}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{inStage.length}</span>
                </div>
                <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto p-0.5">
                  {inStage.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                      Nothing here yet
                    </p>
                  ) : (
                    inStage.map((card) => (
                      <ProjectCard key={card.row.id} card={card} folders={foldersByClient.get(card.row.id) ?? []} />
                    ))
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}

function ProjectCard({ card, folders }: { card: ProjectCardData; folders: { id: string; name: string }[] }) {
  const [foldersOpen, setFoldersOpen] = useState(false)
  const { row, tasks, done, people } = card
  const deadline = row.endDate
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <Link href={`/dashboard/projects/${row.id}`} className="flex min-w-0 items-center gap-2 hover:underline">
        <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="truncate text-sm font-semibold">{row.name}</span>
      </Link>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <LetterAvatar label={row.brand} className="size-4 text-[9px]" />
        <span className="truncate">{row.brand}</span>
      </span>
      {deadline && (
        <p className="text-xs text-muted-foreground">
          Deadline <span className="font-medium text-foreground">{dayFormatter.format(new Date(`${deadline}T00:00:00`))}</span>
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
          href={`/dashboard/projects/${row.id}`}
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
                    href={`/dashboard/projects/${row.id}?view=folders&folder=${encodeURIComponent(f.id)}`}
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
