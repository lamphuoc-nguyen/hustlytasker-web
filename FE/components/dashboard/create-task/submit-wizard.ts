import { ApiError, createTask, createTaskBatch } from "@/lib/api"
import type { CreateTaskBatchRow } from "@/lib/api"
import { DEFAULT_USD_TO_VND_RATE } from "@/lib/constants/task"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { getVideoNames, type CreateTaskFormData } from "@/components/dashboard/create-task/types"

/**
 * Submits a `CreateTaskDialog` form to the backend — one task, or a Velox
 * batch (one per video name) sharing client/type/deadline/price. Shared by
 * every `CreateTaskDialog` caller (tasks-view.tsx, board-widgets-panel.tsx)
 * so the single-vs-batch branching and field mapping live in exactly one
 * place. Callers that keep their own task list (tasks-view.tsx) still need
 * to re-fetch it themselves on a `null` (success) return — this function has
 * no list of its own to refresh.
 */
export async function submitTaskWizard(
  workspaceId: string | null,
  form: CreateTaskFormData
): Promise<string | null> {
  if (!workspaceId) return "No active workspace."
  const videoNames = getVideoNames(form.videoNames)
  if (videoNames.length === 0) return "Add at least one video name."

  const clientId = form.clientId.trim() ? Number(form.clientId) : undefined
  const deadline = form.deadline ? `${form.deadline}T00:00:00` : undefined
  const jobPriceUSD = form.jobPriceUsd ? Number(form.jobPriceUsd) : undefined
  const wageVND = form.editorRewardVnd ? Number(form.editorRewardVnd) : undefined
  const assigneeId = form.assigneeId || undefined

  try {
    if (videoNames.length === 1) {
      // Single task — the batch endpoint doesn't accept asset links/notes, so
      // only go through here when there's exactly one video to carry them.
      const resources = [
        form.rawFootage,
        form.bRolls && `B-rolls: ${form.bRolls}`,
        form.script && `Script: ${form.script}`,
      ]
        .filter(Boolean)
        .join("\n")

      await createTask(workspaceId, {
        title: videoNames[0],
        clientId,
        assigneeId,
        deadline,
        type: form.taskType,
        jobPriceUSD,
        wageVND,
        exchangeRate: DEFAULT_USD_TO_VND_RATE,
        references: form.references || undefined,
        resources: resources || undefined,
        collectFilesLink: form.collectedFile || undefined,
        fileLink: form.submission || undefined,
        notesEn: form.notes ? sanitizeNotesHtml(form.notes) : undefined,
      })
    } else {
      // Velox batch — one Task per video name, sharing client/type/deadline/price.
      // Asset links and notes aren't part of the batch DTO, so they're dropped here.
      const rows: CreateTaskBatchRow[] = videoNames.map((title) => ({
        title,
        clientId,
        assigneeId,
        deadline,
        type: form.taskType,
        jobPriceUSD,
        wageVND,
        exchangeRate: DEFAULT_USD_TO_VND_RATE,
      }))
      await createTaskBatch(workspaceId, { rows, skipInvalid: false })
    }
    return null
  } catch (err) {
    return err instanceof ApiError ? err.message : "Failed to create task(s)."
  }
}
