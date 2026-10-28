import { ApiError, createClient } from "@/lib/api"
import { deadlinePayload } from "@/lib/deadline"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { createTasks, type SharedTaskFields } from "@/components/dashboard/create-task/create-task-request"
import { INVALID_AMOUNT, pricingRequest, wizardPricing } from "@/components/dashboard/create-task/pricing-values"
import {
  getVideoNames,
  type CreateTaskFormData,
  type OnClientCreated,
} from "@/components/dashboard/create-task/types"

/**
 * QA VQ-16 — every wizard field to its API field, the same for one task and for a batch (catalogue [ADD-02] a):
 * Manager → `managerId`, Period → `payrollPeriodId`, Editor → `assigneeId`, Notes → `notesEn`, Collect file →
 * `collectFilesLink`, and the links inside the create call — Raw footage → `links.linkRaw`, B-rolls →
 * `links.linkBroll`, Submit file → `links.submissionFolder`, References → `links.referenceLink`, Script →
 * `links.scriptLink`. Nothing goes to `fileLink`: that is the Delivery folder, empty at creation ([ADD-02] b). The price
 * and the pay go as "Create several tasks" sends them (`pricingRequest`): `jobPriceUSD` / `wageVND` for dollars and dong,
 * the four currency fields for any other pair.
 */
export function wizardTaskFields(form: CreateTaskFormData, clientId: number | undefined): SharedTaskFields {
  return {
    clientId,
    managerId: form.managerId,
    payrollPeriodId: form.payrollPeriodId,
    assigneeId: form.assigneeId,
    // The wizard picks a day: all day in the creator's own zone.
    deadline: form.deadline ? (deadlinePayload(form.deadline, "") ?? undefined) : undefined,
    type: form.taskType,
    kind: form.kind,
    ...pricingRequest(wizardPricing(form)),
    notesEn: form.notes ? sanitizeNotesHtml(form.notes) : undefined,
    collectFilesLink: form.collectedFile,
    links: {
      linkRaw: form.rawFootage,
      linkBroll: form.bRolls,
      submissionFolder: form.submission,
      referenceLink: form.references,
      scriptLink: form.script,
    },
  }
}

/**
 * Submits a `CreateTaskDialog` form to the backend — one task, or a Velox
 * batch (one per video name) sharing every field. Shared by every
 * `CreateTaskDialog` caller so the single-vs-batch branching and field mapping
 * live in exactly one place (`wizardTaskFields` → `createTasks`). Callers that
 * keep their own task list still need to re-fetch it themselves on a `null`
 * (success) return — this function has no list of its own to refresh.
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
  if (!workspaceId) return "No active folder."
  const videoNames = getVideoNames(form.videoNames, form.kind)
  if (videoNames.length === 0) return form.kind === "PARENT" ? "Name the deliverable." : "Add at least one name."
  // An amount that can't be read stops the create before anything (a new client included) is made.
  if (!pricingRequest(wizardPricing(form))) return INVALID_AMOUNT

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

  try {
    // One call: the single route for one name, the batch route (all or nothing) for several — the links included.
    const createdIds = await createTasks(workspaceId, videoNames, wizardTaskFields(form, clientId))
    onTasksCreated?.(createdIds)
    return null
  } catch (err) {
    return assigneeErrorMessage(err, "Failed to create task(s).")
  }
}
