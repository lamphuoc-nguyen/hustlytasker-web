"use client"

import { createContext, useContext } from "react"

import type { BillingProfileResponse, ClientResponse, UnbilledTaskResponse } from "@/lib/api"

import type { SheetFigures, FigureMismatch } from "./invoice-math"
import type { InvoiceDoc, LinePatch, PartyDraft } from "./invoice-model"
import type { FieldIssue } from "./invoice-validation"
import type { PreviewStatus } from "./use-invoice-preview"

/** The side panel sections a paper region can send the user to. */
export type PanelSectionId = "tasks" | "payment" | "deposit" | "send"

export type TextField =
  | "title"
  | "invoiceNumber"
  | "dueDateLabel"
  | "poReference"
  | "notes"
  | "terms"
  | "paymentLink"

export interface EditorActions {
  setText: (field: TextField, value: string) => void
  setParty: (party: "issuer" | "billTo", key: keyof PartyDraft, value: string) => void
  setIssueDate: (iso: string) => void
  setDue: (preset: InvoiceDoc["duePreset"], customDate?: string) => void
  setDiscount: (mode: InvoiceDoc["discountMode"], value: number | null) => void
  setTax: (value: number | null) => void
  updateLine: (key: string, patch: LinePatch, label: string) => void
  addLine: () => void
  /** A new manual line right below `key`, under the same heading. */
  addLineBelow: (key: string) => void
  /** Renames the heading that starts at line `key` (a blank name removes it). */
  renameHeading: (key: string, label: string) => void
  /** A line's description lost focus: from now on an empty one is flagged (a just-added line isn't, until then). */
  leaveLine: (key: string) => void
  duplicateLine: (key: string) => void
  removeLine: (key: string) => void
  moveLine: (key: string, toIndex: number) => void
  ungroupLine: (key: string) => void
  resetTaskLine: (key: string, part: "price" | "description") => void
  /** The due preset picked last is the next invoice's default on this device. */
  rememberDuePreset: (preset: InvoiceDoc["duePreset"]) => void
  /** A popover's live change: shown at once, recorded as one step when the popover closes (`recordSince`). */
  live: (update: (doc: InvoiceDoc) => InvoiceDoc) => void
  recordSince: (from: InvoiceDoc, label: string) => void
  /** Opens (and focuses) a side panel section: the drawer or the Settings tab on smaller screens. */
  openSection: (section: PanelSectionId) => void
  /**
   * QA S5 (BUG-S5-024): a number cell holds text that is not a number for its field ("1.5" in QTY, "-5" or "1e9" in
   * RATE). The value is NOT written — the editor keeps the last good one — and this puts an error on the field so the
   * action bar blocks Create instead of letting a quietly rewritten number be issued. `null` clears it.
   */
  reportMalformed?: (field: string, message: string | null) => void
}

export interface EditorContextValue {
  client: ClientResponse
  workspaceId: string
  doc: InvoiceDoc
  /** The figures the paper shows: the server's once its preview is fresh, else the live forecast. */
  figures: SheetFigures
  localFigures: SheetFigures
  /** The server's figures are on the paper. */
  serverFresh: boolean
  mismatches: FigureMismatch[]
  /** The client's deposit balance as the fresh preview read it (`currentDepositBalance`); null when not fresh. */
  depositBalanceNow?: number | null
  previewStatus: PreviewStatus
  retryPreview: () => void
  /** Printed before every figure ("$", "VND"…). */
  currency: string
  /** The billing currency code money is typed in. */
  currencyCode: string
  scale: number
  issues: Map<string, FieldIssue[]>
  defaults: { issuerName: string | null; billToName: string }
  /** The preview hasn't brought the agency name yet (the From name shows a skeleton). */
  issuerNamePending: boolean
  profile: BillingProfileResponse | null
  profilesLoading: boolean
  tasks: UnbilledTaskResponse[] | null
  tasksLoading: boolean
  /** The "Nothing left to invoice…" copy for the period on screen. */
  nothingLeft: string
  creating: boolean
  actions: EditorActions
  announce: (message: string) => void
  /** A request to focus a field once it renders (after add / duplicate / undo). */
  requestFocus: (field: string) => void
  /** The paper's zoom (a drag moves in the paper's own, unscaled pixels). */
  paperScale: number
  /** A line is being dragged (Esc then cancels the drag, not the editor). */
  setDragging: (dragging: boolean) => void
}

const EditorContext = createContext<EditorContextValue | null>(null)

export const EditorProvider = EditorContext.Provider

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext)
  if (!value) throw new Error("useEditor must be used inside the invoice editor")
  return value
}

/** The editor's context when there is one — for a paper field that also renders on its own in a test. */
export function useEditorIfAny(): EditorContextValue | null {
  return useContext(EditorContext)
}

/** The first error of a field, else its first warning. */
export function fieldIssue(issues: Map<string, FieldIssue[]>, field: string): FieldIssue | undefined {
  const list = issues.get(field)
  if (!list || list.length === 0) return undefined
  return list.find((issue) => issue.severity === "error") ?? list[0]
}
