import { addDays, differenceInCalendarDays, format, isValid, parse } from "date-fns"

import type { ClientResponse, InvoiceResponse, UnbilledTaskResponse } from "@/lib/api"

import { COPY } from "./invoice-copy"
import { roundHalfUp } from "./sheet-format"

/**
 * The editor's document: every field of the sheet, its lines, and the panel settings that change what prints or what
 * is billed. It is plain JSON (the local draft stores it as is) and every edit makes a new one (history keeps the old).
 */

export type LineKind = "task" | "manual" | "group"

export type DuePreset = "receipt" | "net7" | "net15" | "net30" | "custom"

export const DUE_PRESETS: readonly DuePreset[] = ["receipt", "net7", "net15", "net30", "custom"]

export const NET_DAYS: Record<"net7" | "net15" | "net30", number> = { net7: 7, net15: 15, net30: 30 }

export type DiscountMode = "percent" | "amount"

export interface PartyDraft {
  name: string
  address: string
  email: string
}

/** Where a task line came from — editor-only (the task chip), refreshed from the unbilled list. */
export interface TaskSource {
  title: string
  /** The task's price in USD; null = the task has none. */
  price: number | null
  /** The project (root client or sub-client) the task belongs to. */
  clientId: number
  periodName: string | null
}

/** A task folded into a group line, with its line as it was before grouping (Ungroup restores it exactly). */
export interface GroupMember {
  taskId: string
  line: SheetLine
}

export interface SheetLine {
  /** Stable React / dnd key: `task:{id}` for a task line, `group:{project}` for a group, a UUID for a manual line. */
  key: string
  kind: LineKind
  /** kind "task" only. */
  taskId: string | null
  /** kind "task" only. */
  source: TaskSource | null
  /** kind "group" only. */
  members: GroupMember[] | null
  /** kind "group": the project grouped, and its name. */
  projectId: number | null
  projectName: string | null
  description: string
  /** A whole number 1..100 000 (0 while the cell is empty — flagged by validation). */
  quantity: number
  unitPrice: number
  /** Percent, null = none. */
  discountPercent: number | null
  /** kind "group": the rate follows the members' total until the user sets one. */
  priceFromTasks: boolean
  /** kind "group": the description follows the member count until the user edits it. */
  descriptionFromTasks: boolean
  /** kind "group": the member set changed after the user set the rate. */
  membersChanged: boolean
  /**
   * The bold heading the line prints under ("" = none). Consecutive lines with the same label print under one heading
   * row, as the PDF does (API-CONTRACT `items[].groupLabel`). Set by "Group by project: Headings".
   */
  groupLabel: string
}

export interface InvoiceDoc {
  /** "" = "INVOICE". */
  title: string
  /** name "" = the agency's name (prefilled once the server says it). */
  issuer: PartyDraft
  /** name "" = the client's name. */
  billTo: PartyDraft
  /** "" = automatic. */
  invoiceNumber: string
  /** yyyy-MM-dd. */
  issueDate: string
  duePreset: DuePreset
  /** yyyy-MM-dd, used by the "custom" preset. */
  customDueDate: string
  /** "" = "DUE DATE". */
  dueDateLabel: string
  poReference: string
  notes: string
  terms: string
  paymentLink: string
  lines: SheetLine[]
  discountMode: DiscountMode
  /** null = no discount. */
  discountValue: number | null
  /** null = no tax. */
  taxPercent: number | null
  /** The payroll period picked in the panel; null = the default (the newest open one). */
  period: string | null
  billingProfileId: string
  /** A BILLING_CURRENCIES code; "" = the billing profile's currency. */
  currency: string
  /** Group by project: one line per project (group lines). */
  grouped: boolean
  /** Group by project: each project's lines under a bold heading (`groupLabel`). Never on with `grouped`. */
  headings: boolean
  useDeposit: boolean
  depositAmount: number
  sendEmail: boolean
  sendTo: string
  /** The Send to address was typed by hand (it stops following the Bill to email). */
  sendToEdited: boolean
  /** The next unbilled list read for the period ticks its priced tasks (opening, and after a period switch). */
  pendingAutoFill: boolean
}

// ─── Dates ───

const ISO = "yyyy-MM-dd"

export function parseIsoDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = parse(value.slice(0, 10), ISO, new Date())
  return isValid(date) ? date : null
}

export function toIsoDate(date: Date): string {
  return format(date, ISO)
}

/** Today, yyyy-MM-dd, in the browser's time zone (the date the paper shows). */
export function todayIso(): string {
  return toIsoDate(new Date())
}

export function addDaysIso(iso: string, days: number): string {
  const date = parseIsoDate(iso)
  return date ? toIsoDate(addDays(date, days)) : iso
}

/** Whole days from `a` to `b` (b − a); NaN when either isn't a date. */
export function daysBetween(a: string, b: string): number {
  const da = parseIsoDate(a)
  const db = parseIsoDate(b)
  return da && db ? differenceInCalendarDays(db, da) : Number.NaN
}

/** The due date the sheet prints, yyyy-MM-dd — null = "On Receipt". */
export function dueDateOf(doc: Pick<InvoiceDoc, "duePreset" | "customDueDate" | "issueDate">): string | null {
  switch (doc.duePreset) {
    case "receipt":
      return null
    case "custom":
      return doc.customDueDate || null
    default:
      return addDaysIso(doc.issueDate, NET_DAYS[doc.duePreset])
  }
}

/** Where "Email the invoice" sends: the Bill to email until the user types another address. */
export function effectiveSendTo(doc: Pick<InvoiceDoc, "sendTo" | "sendToEdited" | "billTo">): string {
  return doc.sendToEdited ? doc.sendTo : doc.billTo.email
}

// ─── Projects ───

/** The client's projects (itself and its sub-clients, recursively) by id → name. */
export function projectNames(client: ClientResponse): Map<number, string> {
  const names = new Map<number, string>()
  const visit = (c: ClientResponse) => {
    names.set(c.id, c.name)
    for (const sub of c.subsidiaries ?? []) visit(sub)
  }
  visit(client)
  return names
}

export function projectNameOf(names: Map<number, string>, clientId: number, fallback: string): string {
  return names.get(clientId) ?? fallback
}

// ─── Lines ───

export function taskLineKey(taskId: string): string {
  return `task:${taskId}`
}

export function taskLine(task: UnbilledTaskResponse): SheetLine {
  return {
    key: taskLineKey(task.id),
    kind: "task",
    taskId: task.id,
    source: {
      title: task.title,
      price: task.jobPriceUSD,
      clientId: task.clientId,
      periodName: task.payrollPeriodName,
    },
    members: null,
    projectId: null,
    projectName: null,
    description: task.title,
    quantity: 1,
    unitPrice: task.jobPriceUSD ?? 0,
    discountPercent: null,
    priceFromTasks: false,
    descriptionFromTasks: false,
    membersChanged: false,
    groupLabel: "",
  }
}

export function manualLine(key: string, groupLabel = ""): SheetLine {
  return {
    key,
    kind: "manual",
    taskId: null,
    source: null,
    members: null,
    projectId: null,
    projectName: null,
    description: "",
    quantity: 1,
    unitPrice: 0,
    discountPercent: null,
    priceFromTasks: false,
    descriptionFromTasks: false,
    membersChanged: false,
    groupLabel,
  }
}

/** One line's amount: qty × rate × (1 − disc/100), HALF_UP to the currency's scale (the server's formula). */
export function lineAmount(line: Pick<SheetLine, "quantity" | "unitPrice" | "discountPercent">, scale: number): number {
  const disc = line.discountPercent && line.discountPercent > 0 ? line.discountPercent : 0
  return roundHalfUp((line.quantity * line.unitPrice * (100 - disc)) / 100, scale)
}

/** Every task id the lines bill: task lines and group members. */
export function billedTaskIds(lines: SheetLine[]): string[] {
  const ids: string[] = []
  for (const line of lines) {
    if (line.kind === "task" && line.taskId) ids.push(line.taskId)
    if (line.kind === "group") for (const m of line.members ?? []) ids.push(m.taskId)
  }
  return ids
}

/** The task line (or group) that bills `taskId`, if any. */
export function lineOfTask(lines: SheetLine[], taskId: string): SheetLine | undefined {
  return lines.find(
    (line) =>
      (line.kind === "task" && line.taskId === taskId) ||
      (line.kind === "group" && (line.members ?? []).some((m) => m.taskId === taskId)),
  )
}

/** Where a newly ticked task's line goes: right after the last task or group line (else first). */
function taskInsertIndex(lines: SheetLine[]): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].kind !== "manual") return i + 1
  }
  return 0
}

/** A group line's rate and description recomputed from its members (only the parts still following them). */
export function refreshGroup(line: SheetLine, scale: number): SheetLine {
  const members = line.members ?? []
  const total = roundHalfUp(
    members.reduce((sum, m) => sum + lineAmount(m.line, scale), 0),
    scale,
  )
  return {
    ...line,
    unitPrice: line.priceFromTasks ? total : line.unitPrice,
    description: line.descriptionFromTasks
      ? COPY.groupDescription(line.projectName ?? "", members.length)
      : line.description,
  }
}

function groupLine(projectId: number, projectName: string, members: GroupMember[], scale: number): SheetLine {
  return refreshGroup(
    {
      key: `group:${projectId}`,
      kind: "group",
      taskId: null,
      source: null,
      members,
      projectId,
      projectName,
      description: "",
      quantity: 1,
      unitPrice: 0,
      discountPercent: null,
      priceFromTasks: true,
      descriptionFromTasks: true,
      membersChanged: false,
      groupLabel: "",
    },
    scale,
  )
}

export interface LineContext {
  scale: number
  names: Map<number, string>
  /** The root client's name — the label of a task on the root itself. */
  clientName: string
}

/**
 * Group lines by project: each project's task lines become one line at the position of its first member, the rate
 * being the members' total. Manual lines and existing groups stay where they are.
 */
export function groupTaskLines(doc: InvoiceDoc, ctx: LineContext): InvoiceDoc {
  const byProject = new Map<number, GroupMember[]>()
  for (const line of doc.lines) {
    if (line.kind !== "task" || !line.source || !line.taskId) continue
    const list = byProject.get(line.source.clientId) ?? []
    list.push({ taskId: line.taskId, line })
    byProject.set(line.source.clientId, list)
  }
  const placed = new Set<number>()
  const lines: SheetLine[] = []
  for (const line of doc.lines) {
    if (line.kind !== "task" || !line.source) {
      lines.push(line)
      continue
    }
    const project = line.source.clientId
    if (placed.has(project)) continue
    placed.add(project)
    const existing = doc.lines.find((l) => l.kind === "group" && l.projectId === project)
    if (existing) {
      // A group for this project is already on the sheet (grouped before): fold the tasks into it.
      const merged = { ...existing, members: [...(existing.members ?? []), ...(byProject.get(project) ?? [])] }
      const index = lines.findIndex((l) => l.key === existing.key)
      if (index >= 0) lines[index] = refreshGroup(merged, ctx.scale)
      continue
    }
    lines.push(
      groupLine(project, projectNameOf(ctx.names, project, ctx.clientName), byProject.get(project) ?? [], ctx.scale),
    )
  }
  return { ...doc, lines, grouped: true }
}

/** Ungroup one group line: its members' lines come back exactly as they were, at the group's position. */
export function ungroupLine(doc: InvoiceDoc, key: string): InvoiceDoc {
  const lines: SheetLine[] = []
  for (const line of doc.lines) {
    if (line.key === key && line.kind === "group") lines.push(...(line.members ?? []).map((m) => m.line))
    else lines.push(line)
  }
  return { ...doc, lines }
}

/** Group lines by project switched off: every group comes apart. */
export function ungroupAll(doc: InvoiceDoc): InvoiceDoc {
  const lines: SheetLine[] = []
  for (const line of doc.lines) {
    if (line.kind === "group") lines.push(...(line.members ?? []).map((m) => m.line))
    else lines.push(line)
  }
  return { ...doc, lines, grouped: false }
}

// ─── Project headings (API-CONTRACT items[].groupLabel) ───

export type Grouping = "off" | "headings" | "lines"

export const GROUPINGS: readonly Grouping[] = ["off", "headings", "lines"]

export function groupingOf(doc: Pick<InvoiceDoc, "grouped" | "headings">): Grouping {
  return doc.grouped ? "lines" : doc.headings ? "headings" : "off"
}

/** The heading a line prints under when one starts at it (the PDF's rule: a label that differs from the line above). */
export function headingAt(lines: SheetLine[], index: number): string | null {
  const label = lines[index]?.groupLabel?.trim() ?? ""
  if (!label) return null
  const above = index > 0 ? (lines[index - 1].groupLabel?.trim() ?? "") : ""
  return label === above ? null : label
}

/** The keys of the run of lines under the heading that starts at `index` (same label, one after the other). */
export function headingRun(lines: SheetLine[], index: number): string[] {
  const label = lines[index]?.groupLabel?.trim() ?? ""
  const keys: string[] = []
  for (let i = index; i < lines.length && (lines[i].groupLabel?.trim() ?? "") === label; i++) keys.push(lines[i].key)
  return keys
}

/** The project a line bills (a task's client, a group's project); null for a manual line. */
function projectOfLine(line: SheetLine): number | null {
  if (line.kind === "task" && line.source) return line.source.clientId
  if (line.kind === "group") return line.projectId
  return null
}

/**
 * Headings by project: each project's task lines are brought together (at the place of its first line, in their order)
 * under a heading with the project's name. A manual line stays where it is and joins the heading above it; manual
 * lines before the first project print without one.
 */
export function addHeadings(doc: InvoiceDoc, ctx: LineContext): InvoiceDoc {
  const byProject = new Map<number, SheetLine[]>()
  for (const line of doc.lines) {
    const project = projectOfLine(line)
    if (project === null) continue
    byProject.set(project, [...(byProject.get(project) ?? []), line])
  }
  const placed = new Set<number>()
  const ordered: SheetLine[] = []
  for (const line of doc.lines) {
    const project = projectOfLine(line)
    if (project === null) {
      ordered.push(line)
      continue
    }
    if (placed.has(project)) continue
    placed.add(project)
    const label = projectNameOf(ctx.names, project, ctx.clientName)
    for (const member of byProject.get(project) ?? []) ordered.push({ ...member, groupLabel: label })
  }
  let above = ""
  const lines = ordered.map((line) => {
    if (projectOfLine(line) !== null) {
      above = line.groupLabel
      return line
    }
    return line.groupLabel === above ? line : { ...line, groupLabel: above }
  })
  return { ...doc, lines, headings: true }
}

/** Headings off: every line loses its heading; the order stays. */
export function removeHeadings(doc: InvoiceDoc): InvoiceDoc {
  return {
    ...doc,
    headings: false,
    lines: doc.lines.map((line) => (line.groupLabel ? { ...line, groupLabel: "" } : line)),
  }
}

/** Group by project: Off, Headings, or One line per project — from whatever the sheet is now. */
export function setGrouping(doc: InvoiceDoc, grouping: Grouping, ctx: LineContext): InvoiceDoc {
  const flat = removeHeadings(ungroupAll(doc))
  if (grouping === "headings") return addHeadings(flat, ctx)
  if (grouping === "lines") return groupTaskLines(flat, ctx)
  return flat
}

/** Renames the heading that starts at line `key` (every line of its run); a blank name removes it. */
export function renameHeading(doc: InvoiceDoc, key: string, label: string): InvoiceDoc {
  const index = doc.lines.findIndex((line) => line.key === key)
  if (index < 0) return doc
  const run = new Set(headingRun(doc.lines, index))
  const next = label.trim()
  return { ...doc, lines: doc.lines.map((line) => (run.has(line.key) ? { ...line, groupLabel: next } : line)) }
}

/** Tick a task: its line is added at the end of the task lines, or into its project's group when grouping is on. */
export function addTask(doc: InvoiceDoc, task: UnbilledTaskResponse, ctx: LineContext): InvoiceDoc {
  if (lineOfTask(doc.lines, task.id)) return doc
  const line = taskLine(task)
  if (doc.headings && !doc.grouped) {
    // Under its project's heading: after the last line there, else a new heading after the task lines.
    const label = projectNameOf(ctx.names, task.clientId, ctx.clientName)
    let at = -1
    for (let i = doc.lines.length - 1; i >= 0; i--) {
      if (doc.lines[i].groupLabel === label) {
        at = i + 1
        break
      }
    }
    if (at < 0) at = taskInsertIndex(doc.lines)
    const labelled = { ...line, groupLabel: label }
    return { ...doc, lines: [...doc.lines.slice(0, at), labelled, ...doc.lines.slice(at)] }
  }
  if (doc.grouped) {
    const index = doc.lines.findIndex((l) => l.kind === "group" && l.projectId === task.clientId)
    if (index >= 0) {
      const group = doc.lines[index]
      const next = refreshGroup(
        {
          ...group,
          members: [...(group.members ?? []), { taskId: task.id, line }],
          membersChanged: group.membersChanged || !group.priceFromTasks,
        },
        ctx.scale,
      )
      return { ...doc, lines: doc.lines.map((l, i) => (i === index ? next : l)) }
    }
    const group = groupLine(
      task.clientId,
      projectNameOf(ctx.names, task.clientId, ctx.clientName),
      [{ taskId: task.id, line }],
      ctx.scale,
    )
    const at = taskInsertIndex(doc.lines)
    return { ...doc, lines: [...doc.lines.slice(0, at), group, ...doc.lines.slice(at)] }
  }
  const at = taskInsertIndex(doc.lines)
  return { ...doc, lines: [...doc.lines.slice(0, at), line, ...doc.lines.slice(at)] }
}

/** Untick tasks: their lines leave the sheet (a group loses the members, and goes when it has none left). */
export function removeTasks(doc: InvoiceDoc, taskIds: Iterable<string>, scale: number): InvoiceDoc {
  const gone = new Set(taskIds)
  if (gone.size === 0) return doc
  let changed = false
  const lines: SheetLine[] = []
  for (const line of doc.lines) {
    if (line.kind === "task" && line.taskId && gone.has(line.taskId)) {
      changed = true
      continue
    }
    if (line.kind === "group") {
      const members = (line.members ?? []).filter((m) => !gone.has(m.taskId))
      if (members.length !== (line.members ?? []).length) {
        changed = true
        if (members.length === 0) continue
        lines.push(
          refreshGroup({ ...line, members, membersChanged: line.membersChanged || !line.priceFromTasks }, scale),
        )
        continue
      }
    }
    lines.push(line)
  }
  return changed ? { ...doc, lines } : doc
}

/** Select all / Clear on the tasks the search shows. */
export function setTasksBilled(
  doc: InvoiceDoc,
  tasks: UnbilledTaskResponse[],
  billed: boolean,
  ctx: LineContext,
): InvoiceDoc {
  if (!billed) return removeTasks(doc, tasks.map((t) => t.id), ctx.scale)
  return tasks.reduce((next, task) => addTask(next, task, ctx), doc)
}

/** The period's list arrived: tick every priced task (the opening's automatic setup — not an edit). */
export function autoFill(doc: InvoiceDoc, tasks: UnbilledTaskResponse[], ctx: LineContext): InvoiceDoc {
  const priced = tasks.filter((t) => t.jobPriceUSD != null)
  return setTasksBilled({ ...doc, pendingAutoFill: false }, priced, true, ctx)
}

/** Switching period: the old period's task and group lines go, manual lines stay; the new list ticks its priced tasks. */
export function switchPeriod(doc: InvoiceDoc, period: string): InvoiceDoc {
  return {
    ...doc,
    period,
    lines: doc.lines.filter((line) => line.kind === "manual"),
    pendingAutoFill: true,
  }
}

export function removeLine(doc: InvoiceDoc, key: string): InvoiceDoc {
  return { ...doc, lines: doc.lines.filter((line) => line.key !== key) }
}

/** A copy right below. A copy of a task or group line is a manual line: a task is billed once. */
export function duplicateLine(doc: InvoiceDoc, key: string, newKey: string): InvoiceDoc {
  const index = doc.lines.findIndex((line) => line.key === key)
  if (index < 0) return doc
  const original = doc.lines[index]
  const copy: SheetLine = {
    ...manualLine(newKey, original.groupLabel),
    description: original.description,
    quantity: original.quantity,
    unitPrice: original.unitPrice,
    discountPercent: original.discountPercent,
  }
  return { ...doc, lines: [...doc.lines.slice(0, index + 1), copy, ...doc.lines.slice(index + 1)] }
}

export function insertLine(doc: InvoiceDoc, line: SheetLine, index = doc.lines.length): InvoiceDoc {
  return { ...doc, lines: [...doc.lines.slice(0, index), line, ...doc.lines.slice(index)] }
}

export function moveLine(doc: InvoiceDoc, key: string, toIndex: number): InvoiceDoc {
  const from = doc.lines.findIndex((line) => line.key === key)
  if (from < 0) return doc
  const to = Math.max(0, Math.min(doc.lines.length - 1, toIndex))
  if (from === to) return doc
  const lines = [...doc.lines]
  const [moved] = lines.splice(from, 1)
  lines.splice(to, 0, moved)
  if (doc.headings) {
    // A moved line goes under the heading it now sits under: the line above's (at the top, the line below's).
    const neighbour = to > 0 ? lines[to - 1] : lines[to + 1]
    const label = neighbour?.groupLabel ?? ""
    if (label !== moved.groupLabel) lines[to] = { ...moved, groupLabel: label }
  }
  return { ...doc, lines }
}

export type LinePatch = Partial<Pick<SheetLine, "description" | "quantity" | "unitPrice" | "discountPercent">>

/** An edit of one cell. A group's rate or description edited by hand stops following its tasks. */
export function updateLine(doc: InvoiceDoc, key: string, patch: LinePatch): InvoiceDoc {
  return {
    ...doc,
    lines: doc.lines.map((line) => {
      if (line.key !== key) return line
      const next = { ...line, ...patch }
      if (line.kind === "group") {
        if (patch.unitPrice !== undefined && patch.unitPrice !== line.unitPrice) next.priceFromTasks = false
        if (patch.description !== undefined && patch.description !== line.description) next.descriptionFromTasks = false
      }
      return next
    }),
  }
}

/**
 * The unbilled list was read again (stale codes, a restored draft): lines of tasks no longer on it go; a group whose
 * members all left becomes a manual line with the same text and price; task chips take the list's current title,
 * price and period. Returns how many tasks were dropped.
 */
export function reconcileWithTasks(
  doc: InvoiceDoc,
  tasks: UnbilledTaskResponse[],
  scale: number,
): { doc: InvoiceDoc; dropped: number } {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  let dropped = 0
  const refreshSource = (line: SheetLine): SheetLine => {
    const task = line.taskId ? byId.get(line.taskId) : undefined
    return task ? { ...line, source: taskLine(task).source } : line
  }
  const lines: SheetLine[] = []
  for (const line of doc.lines) {
    if (line.kind === "task") {
      if (!line.taskId || !byId.has(line.taskId)) {
        dropped++
        continue
      }
      lines.push(refreshSource(line))
      continue
    }
    if (line.kind === "group") {
      const all = line.members ?? []
      const members = all.filter((m) => byId.has(m.taskId)).map((m) => ({ ...m, line: refreshSource(m.line) }))
      dropped += all.length - members.length
      if (members.length === 0) {
        lines.push({
          ...line,
          kind: "manual",
          members: null,
          projectId: null,
          projectName: null,
          priceFromTasks: false,
          descriptionFromTasks: false,
          membersChanged: false,
        })
        continue
      }
      lines.push(
        members.length === all.length
          ? { ...line, members }
          : refreshGroup({ ...line, members, membersChanged: line.membersChanged || !line.priceFromTasks }, scale),
      )
      continue
    }
    lines.push(line)
  }
  return { doc: { ...doc, lines }, dropped }
}

/** Whether a task line differs from its task (the chip's "Edited" mark). */
export function taskLineEdited(line: SheetLine): boolean {
  if (line.kind !== "task" || !line.source) return false
  return line.description !== line.source.title || line.unitPrice !== (line.source.price ?? 0)
}

// ─── What the client's last invoice repeats ───

/** Sheet details a new invoice for the same client usually repeats, read off its newest invoice. */
export interface SheetPrefill {
  /** The invoice they come from. */
  invoiceNumber: string
  issuer: { address: string; email: string }
  billTo: { address: string; email: string }
  terms: string
  paymentLink: string
}

/**
 * The details of the client's newest (not void) invoice that carries any: the From and Bill to addresses and emails,
 * the terms and the payment link. The names are not repeated — the agency's and the client's current names print by
 * default, and a frozen name may be out of date. Null when no invoice has any (invoices issued before the editor).
 * With `clientId`, only that client's invoices count: a list read for another client (a late response after the sheet
 * switched clients) never prefills this one.
 */
export function lastInvoiceDefaults(
  invoices: InvoiceResponse[] | null | undefined,
  clientId?: number,
): SheetPrefill | null {
  const newestFirst = [...(invoices ?? [])]
    .filter((invoice) => clientId === undefined || invoice.clientId === clientId)
    .filter((invoice) => !/void/i.test(invoice.status))
    .sort((a, b) => (b.issueDate ?? "").localeCompare(a.issueDate ?? ""))
  for (const invoice of newestFirst) {
    const prefill: SheetPrefill = {
      invoiceNumber: invoice.invoiceNumber,
      issuer: { address: invoice.issuer?.address?.trim() ?? "", email: invoice.issuer?.email?.trim() ?? "" },
      billTo: { address: invoice.billTo?.address?.trim() ?? "", email: invoice.billTo?.email?.trim() ?? "" },
      terms: invoice.terms?.trim() ?? "",
      paymentLink: invoice.paymentLink?.trim() ?? "",
    }
    if (prefillFields(prefill).length > 0) return prefill
  }
  return null
}

/** The fields a prefill fills, in sheet order. */
export function prefillFields(prefill: SheetPrefill): ("issuer.address" | "issuer.email" | "billTo.address" | "billTo.email" | "terms" | "paymentLink")[] {
  const fields: ReturnType<typeof prefillFields> = []
  if (prefill.issuer.address) fields.push("issuer.address")
  if (prefill.issuer.email) fields.push("issuer.email")
  if (prefill.billTo.address) fields.push("billTo.address")
  if (prefill.billTo.email) fields.push("billTo.email")
  if (prefill.terms) fields.push("terms")
  if (prefill.paymentLink) fields.push("paymentLink")
  return fields
}

/** The prefill on an opening document (only where the field is still blank). */
export function applyPrefill(doc: InvoiceDoc, prefill: SheetPrefill | null): InvoiceDoc {
  if (!prefill) return doc
  return {
    ...doc,
    issuer: {
      ...doc.issuer,
      address: doc.issuer.address || prefill.issuer.address,
      email: doc.issuer.email || prefill.issuer.email,
    },
    billTo: {
      ...doc.billTo,
      address: doc.billTo.address || prefill.billTo.address,
      email: doc.billTo.email || prefill.billTo.email,
    },
    terms: doc.terms || prefill.terms,
    paymentLink: doc.paymentLink || prefill.paymentLink,
  }
}

/** "Clear" on the prefill notice: the fields still holding the prefilled text go blank. */
export function clearPrefill(doc: InvoiceDoc, prefill: SheetPrefill): InvoiceDoc {
  const blank = (value: string, filled: string) => (filled && value === filled ? "" : value)
  return {
    ...doc,
    issuer: {
      ...doc.issuer,
      address: blank(doc.issuer.address, prefill.issuer.address),
      email: blank(doc.issuer.email, prefill.issuer.email),
    },
    billTo: {
      ...doc.billTo,
      address: blank(doc.billTo.address, prefill.billTo.address),
      email: blank(doc.billTo.email, prefill.billTo.email),
    },
    terms: blank(doc.terms, prefill.terms),
    paymentLink: blank(doc.paymentLink, prefill.paymentLink),
  }
}

// ─── The document ───

export interface InitialDocOptions {
  today: string
  client: ClientResponse
  duePreset: DuePreset
  grouped: boolean
  /** Headings by project (ignored when `grouped`). */
  headings?: boolean
  sendEmail: boolean
  /**
   * The agency's name (owner decision 2026-10-20): the From block starts filled with it, as real text the admin can edit,
   * and it is sent on create. Blank when unknown (the server's preview then supplies it).
   */
  issuerName?: string | null
}

/** What the editor opens on: today's date, the remembered due preset, nothing billed until the list arrives. */
export function initialDoc({
  today,
  client,
  duePreset,
  grouped,
  headings = false,
  sendEmail,
  issuerName,
}: InitialDocOptions): InvoiceDoc {
  return {
    title: "",
    issuer: { name: issuerName?.trim() ?? "", address: "", email: "" },
    billTo: { name: client.name, address: "", email: "" },
    invoiceNumber: "",
    issueDate: today,
    duePreset: duePreset === "custom" ? "receipt" : duePreset,
    customDueDate: "",
    dueDateLabel: "",
    poReference: "",
    notes: "",
    terms: "",
    paymentLink: "",
    lines: [],
    discountMode: "percent",
    discountValue: null,
    taxPercent: null,
    period: null,
    billingProfileId: "",
    currency: "",
    grouped,
    headings: headings && !grouped,
    useDeposit: false,
    depositAmount: 0,
    sendEmail,
    sendTo: "",
    sendToEdited: false,
    pendingAutoFill: true,
  }
}
