import type { TaskBulkResultResponse, TaskListItemResponse } from "@/lib/api"
import { apiCodeMessage, apiErrorMessage } from "@/lib/api-error-messages"
import { payrollCodeMessage, payrollErrorMessage } from "@/lib/payroll-errors"
import { toast } from "@/components/ui/toast"

export type TaskBulkItems = { taskId: string; version: number }[]

/** How a failed row's code, or a whole-request failure, reads in the result toast. */
export interface ResultWords {
  code: (code: number | null | undefined, fallback: string) => string
  error: (err: unknown, fallback: string) => string
}

export const DEFAULT_WORDS: ResultWords = { code: apiCodeMessage, error: apiErrorMessage }

/** Status moves (cancel included): 1197 = a task of a LOCKED period can't enter or leave Completed / cancelled. */
export const STATUS_WORDS: ResultWords = {
  code: (code, fallback) => payrollCodeMessage(code, "taskStatus", fallback),
  error: (err, fallback) => payrollErrorMessage(err, "taskStatus", fallback),
}

/** The bulk routes are per folder, and a selection on Global View can span several. */
export function bulkGroups(tasks: readonly TaskListItemResponse[], workspaceId: string | null): Map<string, TaskBulkItems> {
  const groups = new Map<string, TaskBulkItems>()
  for (const task of tasks) {
    const source = task.workspaceId || workspaceId || ""
    if (!groups.has(source)) groups.set(source, [])
    groups.get(source)!.push({ taskId: task.id, version: task.version })
  }
  return groups
}

/** One bulk action, a call per folder, ending in one toast that says what moved and why the rest didn't. */
export async function runTaskBulk(
  groups: ReadonlyMap<string, TaskBulkItems>,
  action: string,
  call: (sourceWorkspaceId: string, items: TaskBulkItems) => Promise<{ data: TaskBulkResultResponse }>,
  // Payroll codes are worded per action.
  words: ResultWords = DEFAULT_WORDS,
) {
  try {
    const data: TaskBulkResultResponse = { requested: 0, succeeded: 0, failed: 0, results: [] }
    let firstFailure: string | undefined
    for (const [source, items] of groups) {
      try {
        const result = (await call(source, items)).data
        data.requested += result.requested ?? items.length
        data.succeeded += result.succeeded
        data.failed += result.failed
        data.results.push(...result.results)
        const failure = result.results.find(row => !row.ok)
        if (failure && !firstFailure) firstFailure = words.code(failure.code, "Some tasks couldn't be changed.")
      } catch (err) {
        if (groups.size === 1) throw err
        data.requested += items.length
        data.failed += items.length
        firstFailure ??= words.error(err, "Some tasks couldn't be changed.")
      }
    }
    toast.add({
      type: data.failed === 0 ? "success" : "error",
      title:
        data.failed === 0
          ? `${action}: ${data.succeeded} task${data.succeeded === 1 ? "" : "s"}`
          : `${action}: ${data.succeeded} done, ${data.failed} failed`,
      // Row messages are the backend's (Vietnamese) — show the English text for the row's code.
      description: firstFailure,
    })
  } catch (err) {
    toast.add({
      type: "error",
      title: `${action} failed`,
      description: words.error(err, "Please try again."),
    })
  }
}
