import { ApiError, bulkUpdateTasks, createClient, createTask, createTaskBatch } from "@/lib/api"
import type { CreateTaskBatchRow } from "@/lib/api"
import { DEFAULT_USD_TO_VND_RATE } from "@/lib/constants/task"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { assigneeErrorMessage } from "@/lib/task-errors"
import {
  getVideoNames,
  type CreateTaskFormData,
  type OnClientCreated,
} from "@/components/dashboard/create-task/types"

/**
 * Submits a `CreateTaskDialog` form to the backend — one task, or a Velox
 * batch (one per video name) sharing client/type/deadline/price. Shared by
 * every `CreateTaskDialog` caller (tasks-view.tsx, board-widgets-panel.tsx)
 * so the single-vs-batch branching and field mapping live in exactly one
 * place. Callers that keep their own task list (tasks-view.tsx) still need
 * to re-fetch it themselves on a `null` (success) return — this function has
 * no list of its own to refresh.
 *
 * A `new` client in the form (a name typed into ClientPicker that matched no
 * existing client) is created here, right before the task(s) — never earlier,
 * so a cancelled wizard leaves no stray client behind. `onClientCreated` hands
 * it back as soon as it exists: if the task call then fails, the retry submits
 * it as an existing client instead of creating the same name again (which the
 * backend rejects as a duplicate).
 *
 * `onTasksCreated` gets the new task ids once they exist — the project board uses them to move the tasks
 * into the column its "Add task" was clicked in.
 */
export async function submitTaskWizard(
  workspaceId: string | null,
  form: CreateTaskFormData,
  onClientCreated?: OnClientCreated,
  onTasksCreated?: (taskIds: string[]) => void
): Promise<string | null> {
  if (!workspaceId) return "No active workspace."
  const videoNames = getVideoNames(form.videoNames, form.kind)
  if (videoNames.length === 0) return form.kind === "PARENT" ? "Name the deliverable." : "Add at least one name."

  let clientId: number | undefined
  if (form.client?.kind === "existing") {
    clientId = form.client.id
  } else if (form.client?.kind === "new") {
    const clientName = form.client.name
    try {
      const res = await createClient(workspaceId, { name: clientName })
      clientId = res.data.id
      onClientCreated?.(res.data)
    } catch (err) {
      const reason = err instanceof ApiError ? err.message : "Failed to create client."
      return `Couldn't create client "${clientName}": ${reason}`
    }
  }

  const deadline = form.deadline ? `${form.deadline}T00:00:00` : undefined
  const jobPriceUSD = form.jobPriceUsd ? Number(form.jobPriceUsd) : undefined
  const wageVND = form.editorRewardVnd ? Number(form.editorRewardVnd) : undefined
  const assigneeId = form.assigneeId || undefined

  try {
    let createdIds: string[]
    if (videoNames.length === 1) {
      const res = await createTask(workspaceId, {
        title: videoNames[0],
        clientId,
        assigneeId,
        deadline,
        type: form.taskType,
        kind: form.kind,
        jobPriceUSD,
        wageVND,
        exchangeRate: DEFAULT_USD_TO_VND_RATE,
        collectFilesLink: form.collectedFile || undefined,
        fileLink: form.submission || undefined,
        notesEn: form.notes ? sanitizeNotesHtml(form.notes) : undefined,
      })
      createdIds = [res.data.id]
    } else {
      // Velox batch — one Task per video name, sharing client/type/deadline/price.
      const rows: CreateTaskBatchRow[] = videoNames.map((title) => ({
        title,
        clientId,
        assigneeId,
        deadline,
        type: form.taskType,
        kind: form.kind,
        jobPriceUSD,
        wageVND,
        exchangeRate: DEFAULT_USD_TO_VND_RATE,
      }))
      const res = await createTaskBatch(workspaceId, { rows, skipInvalid: false })
      createdIds = res.data.taskIds
    }

    // VX-TASK-CREATE-001 — the resource links, written by the server into the subfields they belong to.
    //
    // This used to be packed here as "<raw>\nB-rolls: …\nScript: …" and sent as `resources`, which is not the
    // format the columns hold (`RAW: … | BROLL: … | SUBMISSION: …`, and the script lives in `references` as
    // `SCRIPT:`). Anything but a bare link therefore came back out as ONE raw-footage value — the whole blob,
    // newlines and all — in the task list's footage cell, and the B-roll and script fields stayed empty forever.
    // The bulk links route is the merge the server owns, so it is the only thing that writes the packing; it also
    // means several videos created together each get their own copy of the links, which the batch route drops.
    const links = {
      ...(form.rawFootage.trim() ? { linkRaw: form.rawFootage.trim() } : {}),
      ...(form.bRolls.trim() ? { linkBroll: form.bRolls.trim() } : {}),
      ...(form.script.trim() ? { scriptLink: form.script.trim() } : {}),
      ...(form.references.trim() ? { referenceLink: form.references.trim() } : {}),
    }
    if (createdIds.length > 0 && Object.keys(links).length > 0) {
      // Fresh tasks are version 0 — nothing has edited them between the two calls but another person, and the
      // server answers that with a per-row failure rather than overwriting.
      const res = await bulkUpdateTasks(workspaceId, {
        items: createdIds.map((taskId) => ({ taskId, version: 0 })),
        links,
      })
      const failed = res.data.results.filter((row) => !row.ok)
      if (failed.length > 0) {
        onTasksCreated?.(createdIds)
        return `The task${createdIds.length === 1 ? " was" : "s were"} created, but the resource links weren't saved: ${
          failed[0].message ?? "please add them on the task."
        }`
      }
    }

    onTasksCreated?.(createdIds)
    return null
  } catch (err) {
    return assigneeErrorMessage(err, "Failed to create task(s).")
  }
}
