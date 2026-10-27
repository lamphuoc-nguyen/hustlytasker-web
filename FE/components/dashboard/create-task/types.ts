import type { ClientResponse, TaskKind } from "@/lib/api"

/**
 * The Client field's value. `existing` is a client from the Clients page;
 * `new` is a name typed into ClientPicker that matched no root client — it's
 * only created (as a root client) when the task is submitted, see
 * submitTaskWizard.
 */
export type ClientSelection =
  | { kind: "existing"; id: number; label: string }
  | { kind: "new"; name: string }

/** Lets submitTaskWizard hand a just-created client back to the dialog — see its doc comment. */
export type OnClientCreated = (client: ClientResponse) => void

export interface CreateTaskFormData {
  /** VX-D26 — media, document or parent deliverable; picked from the "New task" menu. */
  kind: TaskKind
  client: ClientSelection | null
  managerId: string
  /** Payroll period round C — the picked OPEN period; "" = the workspace's newest OPEN one (the server default). */
  payrollPeriodId: string
  taskType: string
  deadline: string
  assigneeId: string
  videoNames: string
  /** The client price as typed, in clientCurrency (the name is kept so older drafts still restore). */
  jobPriceUsd: string
  /** The editor pay as typed, in editorCurrency (the name is kept so older drafts still restore). */
  editorRewardVnd: string
  /** A billing currency code — what the client price is in. */
  clientCurrency: string
  /** A billing currency code — what the editor pay is in. */
  editorCurrency: string
  rawFootage: string
  collectedFile: string
  bRolls: string
  references: string
  submission: string
  script: string
  notes: string
}

export const emptyCreateTaskForm: CreateTaskFormData = {
  kind: "MEDIA",
  client: null,
  managerId: "",
  payrollPeriodId: "",
  taskType: "Short form",
  deadline: "",
  assigneeId: "",
  videoNames: "",
  jobPriceUsd: "",
  editorRewardVnd: "",
  clientCurrency: "USD",
  editorCurrency: "VND",
  rawFootage: "",
  collectedFile: "",
  bRolls: "",
  references: "",
  submission: "",
  script: "",
  notes: "",
}

/** The names typed in step 2 — one task each. A parent deliverable is one task: only its first line counts. */
export function getVideoNames(raw: string, kind: TaskKind = "MEDIA"): string[] {
  const names = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
  return kind === "PARENT" ? names.slice(0, 1) : names
}
