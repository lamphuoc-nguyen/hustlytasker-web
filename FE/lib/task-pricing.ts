import { updateTaskPricing, type TaskListItemResponse } from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import { payrollErrorMessage } from "@/lib/payroll-errors"

export interface TaskPricing {
  clientCurrency: string
  clientPrice: number
  editorCurrency: string
  editorAmount: number
}

/** Each amount and currency is independent; untouched fields are omitted from the request. */
export type TaskPricingFields = Partial<Record<keyof TaskPricing, boolean>>

/** Keep each task's own version and untouched quote/pay. The pricing endpoint enforces permissions and payroll locks. */
export async function saveTaskPricing(
  tasks: readonly TaskListItemResponse[],
  pricing: TaskPricing,
  fields: TaskPricingFields,
  reload: () => Promise<void>,
): Promise<string | null> {
  const patch = Object.fromEntries(Object.entries(pricing).filter(([key]) => fields[key as keyof TaskPricing]))
  if (!Object.keys(patch).length) return null
  const failures: string[] = []
  for (const task of tasks) {
    // Also makes a partial-success retry leave already saved tasks (and their exchange rates) alone.
    if (Object.entries(patch).every(([key, value]) => task[key as keyof TaskPricing] === value)) continue
    try {
      await updateTaskPricing(task.id, { ...patch, version: task.version })
    } catch (error) {
      const message = apiErrorCode(error) === 1128
        ? "Changed by someone else. Review the reloaded prices before saving again."
        : payrollErrorMessage(error, "taskMoney", "Couldn't save the prices.")
      failures.push(tasks.length === 1 ? message : `${task.title}: ${message}`)
    }
  }
  // Refresh after partial failure as well, so retries use current versions and values.
  await reload()
  if (!failures.length) return null
  if (tasks.length === 1) return failures[0]
  const more = failures.length > 3 ? ` (+${failures.length - 3} more)` : ""
  return `Saved pricing for ${tasks.length - failures.length} of ${tasks.length} tasks. ${failures.length} failed. ${failures.slice(0, 3).join(" ")}${more}`
}
