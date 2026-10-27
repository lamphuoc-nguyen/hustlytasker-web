import type { TaskKind } from "@/lib/api"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import { isBillingCurrency } from "@/components/dashboard/create-task/pricing-values"
import {
  emptyCreateTaskForm,
  getVideoNames,
  type ClientSelection,
  type CreateTaskFormData,
} from "@/components/dashboard/create-task/types"

/**
 * What the create-task drafts hold (VQ-20), and the shape checks a stored draft passes before it is restored — a
 * draft from an older build, or one edited by hand, must read as "no draft", never as a half-broken form.
 */

const WIZARD_STEPS = 5

/** The 5-step wizard: every field typed or picked, and the step it was on. */
export interface WizardDraft {
  form: CreateTaskFormData
  step: number
}

/** "Several tasks": every field of the form, exactly as typed (the task list one name per line). */
export interface SeveralTasksDraft {
  resourceLinkDrafts?: Partial<Record<import("@/lib/api/task-resources").ResourceSlot, string>>
  resourceItems?: import("@/lib/api/task-resources").ResourceInput[]
  kind: TaskKind
  type: string
  brandId: number | null
  projectId: number | null
  deadlineDate: string
  deadlineTime: string
  /** "" = nobody picked: the creator manages the tasks (the server default). */
  managerId: string
  /** Payroll period round C — "" = nothing picked: the newest OPEN period (the server default). */
  payrollPeriodId: string
  assigneeId: string
  /** The client price exactly as typed, in clientCurrency (name kept from before currencies). */
  usdText: string
  /** The editor pay amount, in editorCurrency. */
  wage: number
  /** A billing currency code; missing in a draft from before currencies = "USD", what usdText meant then. */
  clientCurrency: string
  /** A billing currency code; missing in a draft from before currencies = "VND", what wage meant then. */
  editorCurrency: string
  linkRaw: string
  linkBroll: string
  collectFiles: string
  submissionFolder: string
  references: string
  notes: string
  tagIds: string[]
  names: string
}

export const EMPTY_SEVERAL_TASKS_DRAFT: SeveralTasksDraft = {
  kind: "MEDIA",
  resourceItems: [],
  resourceLinkDrafts: {},
  type: taskKindOption("MEDIA").types[0],
  brandId: null,
  projectId: null,
  deadlineDate: "",
  deadlineTime: "",
  managerId: "",
  payrollPeriodId: "",
  assigneeId: "",
  usdText: "",
  wage: 0,
  clientCurrency: "USD",
  editorCurrency: "VND",
  linkRaw: "",
  linkBroll: "",
  collectFiles: "",
  submissionFolder: "",
  references: "",
  notes: "",
  tagIds: [],
  names: "",
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isTaskKind(value: unknown): value is TaskKind {
  return TASK_KIND_OPTIONS.some((option) => option.kind === value)
}

function isId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value)
}

function parseClient(value: unknown): ClientSelection | null | undefined {
  if (value === null) return null
  if (!isRecord(value)) return undefined
  if (value.kind === "existing" && isId(value.id) && typeof value.label === "string") {
    return { kind: "existing", id: value.id, label: value.label }
  }
  if (value.kind === "new" && typeof value.name === "string") return { kind: "new", name: value.name }
  return undefined
}

/** The fields naming the currency of an amount: a code that isn't a billing currency would change what it means. */
const CURRENCY_FIELDS = new Set(["clientCurrency", "editorCurrency"])

/**
 * The wizard form, field by field against emptyCreateTaskForm: a string field missing from an older draft takes its
 * empty value (a currency: USD / VND, what the amounts meant then), a field of the wrong type, an unknown currency or
 * an unknown kind/client rejects the whole draft.
 */
function parseCreateTaskForm(value: unknown): CreateTaskFormData | null {
  if (!isRecord(value) || !isTaskKind(value.kind)) return null
  const client = parseClient(value.client ?? null)
  if (client === undefined) return null
  const form: Record<string, unknown> = { ...emptyCreateTaskForm, kind: value.kind, client }
  for (const [field, fallback] of Object.entries(emptyCreateTaskForm)) {
    if (typeof fallback !== "string" || field === "kind") continue
    const stored = value[field]
    if (stored === undefined) continue
    if (typeof stored !== "string") return null
    if (CURRENCY_FIELDS.has(field) && !isBillingCurrency(stored)) return null
    form[field] = stored
  }
  return form as unknown as CreateTaskFormData
}

/** The furthest step the restored form can stand on — the wizard's own Next rules, so no step is skipped. */
export function reachableWizardStep(form: CreateTaskFormData, step: number): number {
  const wanted = Math.min(WIZARD_STEPS, Math.max(1, Math.trunc(step)))
  if (!form.deadline) return 1
  if (getVideoNames(form.videoNames, form.kind).length === 0) return Math.min(wanted, 2)
  return wanted
}

export function parseWizardDraft(value: unknown): WizardDraft | null {
  if (!isRecord(value)) return null
  const form = parseCreateTaskForm(value.form)
  if (!form) return null
  const step = typeof value.step === "number" && Number.isFinite(value.step) ? value.step : 1
  return { form, step: reachableWizardStep(form, step) }
}

export function parseSeveralTasksDraft(value: unknown): SeveralTasksDraft | null {
  if (!isRecord(value) || !isTaskKind(value.kind)) return null
  const draft: Record<string, unknown> = { ...EMPTY_SEVERAL_TASKS_DRAFT, kind: value.kind }
  for (const [field, fallback] of Object.entries(EMPTY_SEVERAL_TASKS_DRAFT)) {
    if (field === "kind") continue
    const stored = value[field]
    if (stored === undefined) continue
    if (typeof fallback === "string") {
      if (typeof stored !== "string") return null
      // A missing currency is the old meaning (USD / VND); an unknown one would silently change what the amount means.
      if (CURRENCY_FIELDS.has(field) && !isBillingCurrency(stored)) return null
    } else if (field === "brandId" || field === "projectId") {
      if (stored !== null && !isId(stored)) return null
    } else if (field === "wage") {
      if (typeof stored !== "number" || !Number.isFinite(stored) || stored < 0) return null
    } else if (field === "resourceLinkDrafts") {
      if (!isRecord(stored) || !Object.entries(stored).every(([key, val]) => ["RAW_FOOTAGE","BROLLS","COLLECT_FILES","SUBMISSION_FOLDER","REFERENCES","SCRIPT"].includes(key) && typeof val === "string")) return null
    } else if (field === "resourceItems") {
      if (!Array.isArray(stored) || stored.length > 120 || !stored.every(item => isRecord(item) &&
        ["RAW_FOOTAGE","BROLLS","COLLECT_FILES","SUBMISSION_FOLDER","REFERENCES","SCRIPT"].includes(String(item.slot)) &&
        ["URL","FILE","LIBRARY_ASSET","LIBRARY_FOLDER"].includes(String(item.kind)) &&
        ["url","resourceFileId","libraryAssetId","libraryFolderId","label"].every(key => item[key] == null || typeof item[key] === "string"))) return null
    } else if (field === "tagIds") {
      if (!Array.isArray(stored) || !stored.every((id) => typeof id === "string")) return null
    }
    draft[field] = stored
  }
  const parsed = draft as unknown as SeveralTasksDraft
  // A type from another kind's list (an older draft) falls back to the kind's first one, as switching kind does.
  const types = taskKindOption(parsed.kind).types
  if (!types.includes(parsed.type)) parsed.type = types[0]
  return parsed
}
