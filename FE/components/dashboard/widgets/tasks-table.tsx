"use client"

import { useMemo, useState } from "react"
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Search,
  SlidersHorizontal,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { mockTasks, type TaskStatus } from "@/lib/mock/dashboard"

const FILTER_TABS = ["Assignee", "Progress", "Revise", "Complete"] as const
const ROWS_PER_PAGE = 5

const statusStyles: Record<TaskStatus, string> = {
  "To Do": "bg-muted text-muted-foreground",
  "In Progress": "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  "In Review": "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  Done: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
}

function PillField({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground">
      {children}
      <ChevronDown className="size-3" />
    </span>
  )
}

export default function TasksTable() {
  const [activeTab, setActiveTab] =
    useState<(typeof FILTER_TABS)[number]>("Assignee")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(1)

  const filtered = useMemo(
    () =>
      mockTasks.filter((t) =>
        t.name.toLowerCase().includes(query.trim().toLowerCase())
      ),
    [query]
  )
  const pageCount = Math.max(1, Math.ceil(filtered.length / ROWS_PER_PAGE))
  const currentPage = Math.min(page, pageCount)
  const rows = filtered.slice(
    (currentPage - 1) * ROWS_PER_PAGE,
    currentPage * ROWS_PER_PAGE
  )

  function goToPage(p: number) {
    setPage(Math.min(Math.max(p, 1), pageCount))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
              activeTab === tab
                ? "border-foreground text-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            )}
          >
            <span
              className={cn(
                "size-2 rounded-full border",
                activeTab === tab
                  ? "border-foreground bg-foreground"
                  : "border-muted-foreground"
              )}
            />
            {tab}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Search tasks..."
              className="h-9 w-52 rounded-full border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <Button size="sm" className="gap-1.5 rounded-full">
            <SlidersHorizontal className="size-3.5" />
            View
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                <th className="px-5 py-3 font-medium">Task Name</th>
                <th className="px-5 py-3 font-medium">Type</th>
                <th className="px-5 py-3 font-medium">Assignee</th>
                <th className="px-5 py-3 font-medium">Deadline</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="w-10 px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((task, i) => (
                <tr
                  key={task.id}
                  className={cn(
                    "border-b border-border last:border-0",
                    i % 2 === 1 && "bg-muted/30"
                  )}
                >
                  <td className="px-5 py-3">
                    <p className="font-medium text-foreground">{task.name}</p>
                    {task.subtitle && (
                      <p className="text-xs text-muted-foreground">
                        {task.subtitle}
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <PillField>{task.type}</PillField>
                  </td>
                  <td className="px-5 py-3">
                    <PillField>{task.assignee}</PillField>
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground">
                      <CalendarDays className="size-3.5" />
                      {task.deadline}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                        statusStyles[task.status]
                      )}
                    >
                      {task.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      title="More actions"
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}

              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-sm text-muted-foreground"
                  >
                    No tasks match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(currentPage - 1)}
          disabled={currentPage === 1}
          className="gap-1"
        >
          <ChevronLeft className="size-4" />
          Back
        </Button>

        <div className="flex items-center gap-1">
          {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => goToPage(p)}
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-sm font-medium transition-colors",
                p === currentPage
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              {p}
            </button>
          ))}
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => goToPage(currentPage + 1)}
          disabled={currentPage === pageCount}
          className="gap-1"
        >
          Next
          <ChevronRight className="size-4" />
        </Button>
      </div>
    </div>
  )
}
