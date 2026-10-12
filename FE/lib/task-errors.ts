import { apiErrorMessage } from "@/lib/api-error-messages"

/**
 * Why assigning (or creating a task with an assignee) was refused, in English. Backend messages are Vietnamese, so the
 * text comes from the shared code table in lib/api-error-messages.ts; unknown codes show `fallback`.
 */
export function assigneeErrorMessage(err: unknown, fallback: string): string {
  return apiErrorMessage(err, fallback)
}
