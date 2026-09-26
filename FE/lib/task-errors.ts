import { ApiError } from "@/lib/api"

/** Backend messages are Vietnamese; these are the reasons assigning (or creating a task with an assignee) is refused. */
const ASSIGNEE_ERROR_MESSAGES: Record<number, string> = {
  1131: "That person isn't in this workspace.",
  1132: "That person can't take new tasks while they're on rank D.",
  1256: "That person isn't available at this task's deadline. Check their working hours and time off on the Availability page.",
}

export function assigneeErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  return (err.code !== undefined && ASSIGNEE_ERROR_MESSAGES[err.code]) || err.message
}
