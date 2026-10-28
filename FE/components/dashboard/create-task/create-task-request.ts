import { createTask, createTaskBatch } from "@/lib/api"
import type { BulkTaskLinks, CreateTaskRequest, TaskKind } from "@/lib/api"
import type { DeadlineWrite } from "@/lib/deadline"

/**
 * QA VQ-16 — what every task of one create shares, in the API's own field names. Each create form (the 5-step wizard,
 * "Several tasks", the New Task menu's Untitled task) fills this in once; {@link createTaskRequest} is the only place
 * that turns it into a request body, so the single call and every batch row carry exactly the same fields.
 *
 * There is no `fileLink`: that is the Delivery folder, which stays empty at creation (catalogue [ADD-02] b). A form's
 * "Submission" is `links.submissionFolder`.
 */
export interface SharedTaskFields {
  resourceItems?: import("@/lib/api/task-resources").ResourceInput[]
  propertySet?: "FULL" | "MINIMAL" | string[]
  clientId?: number
  /** The editor; blank = the task waits in the queue. */
  assigneeId?: string
  /** An OWNER/ADMIN of the workspace (else the server answers 1595); blank = no Manager. */
  managerId?: string
  /**
   * Payroll period round C — an OPEN period of the workspace (else 1603 / 1604, nothing created); blank = the server
   * stamps the newest OPEN one, or none when no period is open.
   */
  payrollPeriodId?: string
  /** The deadline's request fields, picked in the creator's zone (lib/deadline.ts `deadlinePayload`); absent = none. */
  deadline?: DeadlineWrite
  type?: string
  kind?: TaskKind
  jobPriceUSD?: number
  wageVND?: number
  /**
   * The client price and the editor pay in their own currencies (the Pricing cell's fields), converted by the server at
   * its current rate. Never sent together with `jobPriceUSD` / `wageVND` — see `pricingRequest`.
   */
  clientCurrency?: string
  clientPrice?: number
  editorCurrency?: string
  editorAmount?: number
  /** Already sanitized HTML. */
  notesEn?: string
  collectFilesLink?: string
  /** Raw footage, B-rolls, submission, reference and script — written by the server inside the create itself. */
  links?: BulkTaskLinks
  /** Video review R1 (V08) — the project subfolder; filed by the server inside the create itself. */
  projectFolderId?: string | null
}

const LINK_KEYS = ["linkRaw", "linkBroll", "submissionFolder", "referenceLink", "scriptLink"] as const

function filled(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/** The links that were filled in, trimmed; `undefined` when there are none. */
function filledLinks(links: BulkTaskLinks | undefined): BulkTaskLinks | undefined {
  if (!links) return undefined
  const out: BulkTaskLinks = {}
  for (const key of LINK_KEYS) {
    const value = filled(links[key])
    if (value) out[key] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * The one field mapper of every create: the request body for one task. The single route sends it as it is; the batch
 * route sends one per title (a batch row takes exactly the single request's fields).
 */
export function createTaskRequest(title: string, fields: SharedTaskFields): CreateTaskRequest {
  return {
    title,
    propertySet: fields.propertySet,
    resourceItems: fields.resourceItems,
    clientId: fields.clientId,
    assigneeId: filled(fields.assigneeId),
    managerId: filled(fields.managerId),
    payrollPeriodId: filled(fields.payrollPeriodId),
    ...fields.deadline,
    type: fields.type,
    kind: fields.kind,
    jobPriceUSD: fields.jobPriceUSD,
    wageVND: fields.wageVND,
    clientCurrency: fields.clientCurrency,
    clientPrice: fields.clientPrice,
    editorCurrency: fields.editorCurrency,
    editorAmount: fields.editorAmount,
    notesEn: fields.notesEn || undefined,
    collectFilesLink: filled(fields.collectFilesLink),
    links: filledLinks(fields.links),
    projectFolderId: filled(fields.projectFolderId ?? undefined),
  }
}

/**
 * Creates one task per title — the single route for one, the batch route (all or nothing) for several — and returns
 * the new ids. Everything, links included, goes in that ONE call: there is no follow-up write that could fail after the
 * tasks exist. API errors are thrown as they are, for the caller to word.
 */
export async function createTasks(workspaceId: string, titles: string[], fields: SharedTaskFields): Promise<string[]> {
  if (titles.length === 0) return []
  if (titles.length === 1) {
    const res = await createTask(workspaceId, createTaskRequest(titles[0], fields))
    return [res.data.id]
  }
  const res = await createTaskBatch(workspaceId, {
    rows: titles.map((title) => createTaskRequest(title, fields)),
    skipInvalid: false,
  })
  return res.data.taskIds
}
