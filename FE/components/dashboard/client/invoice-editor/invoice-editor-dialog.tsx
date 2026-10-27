"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react"
import Link from "next/link"
import { History, Lightbulb, Receipt } from "lucide-react"

import { BILLING_FEATURE_NOT_IN_PLAN, createInvoice, previewInvoicePdf } from "@/lib/api"
import type {
  BillingProfileResponse,
  ClientResponse,
  InvoiceResponse,
  PayrollPeriodFilter,
  UnbilledTaskResponse,
} from "@/lib/api"
import { apiErrorCode } from "@/lib/api-error-messages"
import {
  createTaskDraftKey,
  pruneExpiredCreateTaskDrafts,
  readCreateTaskDraft,
  systemClock,
} from "@/lib/create-task-draft"
import { formatMoney } from "@/lib/currency"
import { useCreateTaskDraft } from "@/lib/hooks/use-create-task-draft"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { cn } from "@/lib/utils"
import { DraftRestoredNotice } from "@/components/dashboard/create-task/draft-restored-notice"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { SEGMENT_SELECTED_CLASS } from "@/components/ui/segmented-toggle"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

import { ActionBar, type PrimaryState } from "./chrome/action-bar"
import { EditorToasts, LeaveConfirmDialog, LiveRegions, type EditorToastItem } from "./chrome/editor-overlays"
import { EditorToolbar, ZoomControl, type EditorMode } from "./chrome/editor-toolbar"
import { EditorProvider, type EditorActions, type EditorContextValue, type PanelSectionId } from "./editor-context"
import { COPY, FIELD_LABELS } from "./invoice-copy"
import { draftPayload, invoiceDraftContext, parseInvoiceDraft } from "./invoice-draft"
import { invoiceErrorMessage, invoicePeriodFilter, STALE_LIST_CODES, type InvoicePdfSource } from "./invoice-errors"
import {
  chromeCurrencyCode,
  computeFigures,
  currencyCodeOf,
  currencyScaleOf,
  figureMismatches,
  profileCurrencyCode,
  serverFigures,
  sheetCurrency,
} from "./invoice-math"
import {
  addTask,
  applyPrefill,
  autoFill,
  billedTaskIds,
  clearPrefill,
  DUE_PRESETS,
  duplicateLine,
  effectiveSendTo,
  GROUPINGS,
  initialDoc,
  insertLine,
  lastInvoiceDefaults,
  lineOfTask,
  manualLine,
  moveLine,
  prefillFields,
  projectNames,
  reconcileWithTasks,
  removeLine,
  removeTasks,
  renameHeading,
  setGrouping,
  setTasksBilled,
  switchPeriod,
  todayIso,
  ungroupLine,
  updateLine,
  type DuePreset,
  type Grouping,
  type InvoiceDoc,
  type LineContext,
} from "./invoice-model"
import { buildInvoiceRequest, newIdempotencyKey, newLineKey, requestSignature } from "./invoice-request"
import {
  errorFieldIssues,
  lineField,
  previewIssues,
  printedDefaultIssues,
  sortIssues,
  validateSheet,
  type FieldIssue,
} from "./invoice-validation"
import { EditorSidePanel, panelSectionId, sectionsNeedingAttention, type PanelProps } from "./panel/editor-side-panel"
import { InvoicePaper } from "./paper/invoice-paper"
import { PAPER, ZOOM_VALUES, zoomScale, type PaperZoom } from "./paper-metrics"
import { formatSheetAmount } from "./sheet-format"
import { useEditorLayout } from "./use-editor-layout"
import { useInvoiceEditor, initialHistory } from "./use-invoice-editor"
import { useInvoiceEditorData, type TasksLoadReason } from "./use-invoice-editor-data"
import { useInvoicePreview } from "./use-invoice-preview"

/**
 * Create invoice as a document (owner request 2026-10-17, UX-SPEC): the invoice is a sheet of paper edited in place,
 * a side panel holds what doesn't print, and a sticky bar creates it. The server's preview checks the figures as the
 * sheet changes; create sends exactly the body the preview checked.
 */

export interface InvoiceEditorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  client: ClientResponse
  workspaceId: string
  onCreated: (invoice: InvoiceResponse, pdfSource: InvoicePdfSource | null) => void
  /** "View invoice" in the success toast (the client sheet scrolls to the row). Without it the toast has no action. */
  onViewInvoice?: (invoiceId: string) => void
  /**
   * The client's invoices, when the caller has them: the newest one's addresses, emails, terms and payment link are
   * the new sheet's starting point (a prefill, not an edit).
   */
  previousInvoices?: InvoiceResponse[] | null
  /**
   * The agency's name (the workspace's team, `Profile.name`) — owner decision 2026-10-20: the From block opens filled with
   * it (real text, editable) and Create sends it. The server's rule is the same (a blank issuer name prints the agency's
   * name), and its preview supplies the name when this is unknown.
   */
  agencyName?: string | null
}

type CloseRequest = (reason: string, event: Event | undefined) => void

const PREF = {
  zoom: "ht:invoice-editor:zoom",
  grouping: "ht:invoice-editor:grouping",
  due: "ht:invoice-editor:due",
  send: "ht:invoice-editor:send",
  hint: "ht:invoice-editor:hint",
} as const

const ON_OFF = ["on", "off"] as const
const HINT = ["show", "hidden"] as const

export function InvoiceEditorDialog(props: InvoiceEditorDialogProps) {
  const { open, onOpenChange, client } = props
  const closeRequest = useRef<CloseRequest | null>(null)
  const paperRegion = useRef<HTMLDivElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (next) {
          onOpenChange(true)
          return
        }
        // X, Esc, a click outside: the editor decides (field → popover → Preview → "Close without creating?").
        if (closeRequest.current) closeRequest.current(details.reason, details.event)
        else onOpenChange(false)
      }}
    >
      {/* Opened from inside the client sheet — see `forceBackdrop` for why outside clicks need it. */}
      <DialogContent
        forceBackdrop
        showClose={false}
        initialFocus={paperRegion}
        className="inset-0 top-0 left-0 flex h-dvh w-auto max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 md:inset-3 md:h-auto md:rounded-2xl md:border md:shadow-xl"
      >
        <DialogTitle className="sr-only">{COPY.dialogTitle(client.name)}</DialogTitle>
        <DialogDescription className="sr-only">{COPY.dialogDescription(client.name)}</DialogDescription>
        <EditorGate {...props} closeRequestRef={closeRequest} paperRegionRef={paperRegion} />
      </DialogContent>
    </Dialog>
  )
}

/** The draft is per user: the editor opens once the signed-in user is known (a moment, the first time). */
function EditorGate({ paperRegionRef, ...props }: InvoiceEditorDialogProps & GateProps) {
  const { user, loading } = useCurrentUser()
  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground" ref={paperRegionRef} tabIndex={-1}>
        <Spinner className="size-4" />
        {COPY.B01}
      </div>
    )
  }
  return <InvoiceEditor {...props} paperRegionRef={paperRegionRef} userId={user?.id ?? null} />
}

interface GateProps {
  closeRequestRef: RefObject<CloseRequest | null>
  paperRegionRef: RefObject<HTMLDivElement | null>
}

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
}

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement) {
    return !["checkbox", "radio", "button", "submit", "range", "color", "file"].includes(target.type)
  }
  return false
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
}

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

function dedupeIssues(issues: FieldIssue[]): FieldIssue[] {
  const seen = new Set<string>()
  return issues.filter((issue) => {
    const key = `${issue.field}|${issue.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function InvoiceEditor({
  client,
  workspaceId,
  onOpenChange,
  onCreated,
  onViewInvoice,
  previousInvoices,
  agencyName,
  userId,
  closeRequestRef,
  paperRegionRef,
}: InvoiceEditorDialogProps & GateProps & { userId: string | null }) {
  const paperRegion = paperRegionRef
  const layout = useEditorLayout()
  const [zoom, setZoom] = useStoredPreference<PaperZoom>(PREF.zoom, "fit", ZOOM_VALUES)
  const [groupingPref, setGroupingPref] = useStoredPreference<Grouping>(PREF.grouping, "off", GROUPINGS)
  const [duePref, setDuePref] = useStoredPreference<DuePreset>(PREF.due, "receipt", DUE_PRESETS)
  const [sendPref, setSendPref] = useStoredPreference<"on" | "off">(PREF.send, "off", ON_OFF)
  const [hintPref, setHintPref] = useStoredPreference<"show" | "hidden">(PREF.hint, "show", HINT)
  const [mod] = useState(() => (isMacPlatform() ? "⌘" : "Ctrl"))

  // ─── The document and its draft ───

  const draftKey = createTaskDraftKey({
    userId,
    workspaceId,
    form: "invoice",
    context: invoiceDraftContext(client.id),
  })
  const [initial] = useState(() => {
    const now = systemClock()
    pruneExpiredCreateTaskDrafts(now)
    const prefill = lastInvoiceDefaults(previousInvoices, client.id)
    const base = applyPrefill(
      initialDoc({
        today: todayIso(),
        client,
        duePreset: duePref,
        grouped: groupingPref === "lines",
        headings: groupingPref === "headings",
        sendEmail: sendPref === "on",
        issuerName: agencyName,
      }),
      prefill,
    )
    const draft = draftKey ? readCreateTaskDraft(draftKey, (data) => parseInvoiceDraft(data, client.id, base), now) : null
    return draft
      ? { doc: draft.data.doc, restored: true, base, today: base.issueDate, prefill }
      : { doc: base, restored: false, base, today: base.issueDate, prefill }
  })
  const editor = useInvoiceEditor(() => initialHistory(initial.doc, initial.restored))
  const { doc, history } = editor
  const [restored, setRestored] = useState(initial.restored)
  const [draftDropped, setDraftDropped] = useState(0)
  // "Filled in from invoice …": shown on a fresh sheet that started from the client's last invoice.
  const [prefillNotice, setPrefillNotice] = useState(!initial.restored && initial.prefill !== null)

  const draftValue = useMemo(
    () => ({ ...draftPayload(client.id, doc), dirty: history.dirty }),
    [client.id, doc, history.dirty],
  )
  const draft = useCreateTaskDraft({
    key: draftKey,
    value: draftValue,
    preset: "invoice",
    isPristine: (value) => !value.dirty,
  })

  // ─── Live regions, toasts, notices ───

  const [polite, setPolite] = useState("")
  const [assertive, setAssertive] = useState("")
  const announce = useCallback((message: string) => setPolite((prev) => (prev === message ? `${message}​` : message)), [])
  const announceAlert = useCallback(
    (message: string) => setAssertive((prev) => (prev === message ? `${message}​` : message)),
    [],
  )
  const [toasts, setToasts] = useState<EditorToastItem[]>([])
  const toastSeq = useRef(0)
  const showToast = useCallback((item: Omit<EditorToastItem, "id">) => {
    toastSeq.current += 1
    const id = toastSeq.current
    setToasts((prev) => [...prev.slice(-2), { ...item, id }])
  }, [])
  const dismissToast = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), [])
  const [listNotice, setListNotice] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [notInPlan, setNotInPlan] = useState(false)
  const createErrorRef = useRef<HTMLDivElement>(null)

  // ─── The latest state, for callbacks that run after a render (a list arriving, Create) ───

  const names = useMemo(() => projectNames(client), [client])
  const latest = useRef<{
    doc: InvoiceDoc
    ctx: LineContext
    periods: Parameters<typeof invoicePeriodFilter>[1] | null
  }>({ doc, ctx: { scale: 2, names, clientName: client.name }, periods: null })

  // ─── Server data ───

  // The From block's name is filled once, automatically: from the agency's name at opening when it is known, else from the
  // server's first preview. After that a blank name is the admin's choice (it still prints the agency's name).
  const issuerPrefilled = useRef(Boolean(initial.base.issuer.name))
  const reconciled = useRef(false)

  const handleTasksLoaded = useCallback(
    (tasks: UnbilledTaskResponse[], reason: TasksLoadReason, loadedFor: PayrollPeriodFilter) => {
      const { doc: current, ctx, periods } = latest.current
      if (current.pendingAutoFill) {
        // Every snapshot still waiting for this period's list gets it, not only the sheet on screen: an edit made before
        // the list arrived must not let Undo take the opening's ticked tasks off again. A snapshot of another period is
        // left alone (its own list fills it).
        editor.amendAll((d) =>
          d.pendingAutoFill && (periods === null || invoicePeriodFilter(d.period, periods) === loadedFor)
            ? autoFill(d, tasks, ctx)
            : d,
        )
        reconciled.current = true
        return
      }
      if (!reconciled.current) {
        // A restored draft: lines of tasks that can't be billed any more go; empty groups keep their text as manual lines.
        reconciled.current = true
        const { dropped } = reconcileWithTasks(current, tasks, ctx.scale)
        editor.amend((d) => reconcileWithTasks(d, tasks, ctx.scale).doc)
        if (dropped > 0) setDraftDropped(dropped)
        return
      }
      const listed = new Set(tasks.map((t) => t.id))
      const gone = billedTaskIds(current.lines).filter((id) => !listed.has(id))
      // Not billable any more: off the sheet, and out of the history too (Undo can't bring them back).
      if (gone.length > 0) editor.amendAll((d) => removeTasks(d, gone, ctx.scale))
      if (reason === "reload" && gone.length === 0) setListNotice(null)
    },
    [editor],
  )

  const pickDefaultProfile = useCallback(
    (profiles: BillingProfileResponse[]) => {
      // Every snapshot (amendAll): an edit made before the profiles arrived must not let Undo blank the bank details.
      editor.amendAll((d) =>
        profiles.some((p) => p.id === d.billingProfileId)
          ? d
          : { ...d, billingProfileId: (profiles.find((p) => p.isDefault) ?? profiles[0])?.id ?? "" },
      )
    },
    [editor],
  )

  const data = useInvoiceEditorData({
    workspaceId,
    clientId: client.id,
    pickedPeriod: doc.period,
    onTasksLoaded: handleTasksLoaded,
    onProfilesLoaded: pickDefaultProfile,
  })

  const profile = data.profiles?.find((p) => p.id === doc.billingProfileId) ?? null
  const printedCurrency = sheetCurrency(doc, profile)
  const scale = currencyScaleOf(printedCurrency)
  const typingCode = currencyCodeOf(printedCurrency) ?? "USD"
  const chromeCode = chromeCurrencyCode(doc, profile)
  const lineCtx = useMemo<LineContext>(() => ({ scale, names, clientName: client.name }), [scale, names, client.name])
  const depositBalance = Math.max(0, client.depositBalance ?? 0)

  // ─── Figures and checks ───

  const localFigures = useMemo(() => computeFigures(doc, { scale, depositBalance }), [doc, scale, depositBalance])
  const amountExample = typingCode === "VND" ? "1.250.000" : "120.50"
  const localIssues = useMemo(
    () =>
      validateSheet(doc, {
        today: initial.today,
        depositBalance,
        subtotal: formatSheetAmount(printedCurrency, localFigures.subtotal),
        subtotalValue: localFigures.subtotal,
        currencyCode: typingCode,
        amountExample,
      }),
    [doc, initial.today, depositBalance, printedCurrency, localFigures.subtotal, typingCode, amountExample],
  )
  const hasLocalErrors = localIssues.some((issue) => issue.severity === "error")
  const onlyManualLines = doc.lines.every((line) => line.kind === "manual")
  const body = useMemo(
    () =>
      (data.listReady || onlyManualLines) && profile && doc.lines.length > 0 && !hasLocalErrors
        ? buildInvoiceRequest(doc, { clientId: client.id, periodFilter: data.periodFilter, profile })
        : null,
    [data.listReady, onlyManualLines, profile, doc, hasLocalErrors, client.id, data.periodFilter],
  )
  const signature = body ? requestSignature(body) : null

  const handleStaleList = useCallback(
    (err: unknown): boolean => {
      const code = apiErrorCode(err)
      if (code === undefined || !STALE_LIST_CODES.has(code)) return false
      setListNotice(COPY.N01[code] ?? invoiceErrorMessage(err, COPY.createFailed))
      data.reloadTasks("reload")
      return true
    },
    [data],
  )

  const lastTotal = useRef<number | null>(null)
  const latestChrome = useRef(chromeCode)
  const handlePreviewData = useCallback(
    (preview: { defaultIssuerName?: string | null; totalDue: number }) => {
      const name = preview.defaultIssuerName
      if (name && !issuerPrefilled.current) {
        issuerPrefilled.current = true
        // The agency's name as the From block's prefill (automatic: no history step, not an edit).
        editor.amendAll((d) => (d.issuer.name ? d : { ...d, issuer: { ...d.issuer, name } }))
      }
      if (lastTotal.current !== null && lastTotal.current !== preview.totalDue) {
        announce(COPY.A08(formatMoney(preview.totalDue, latestChrome.current)))
      }
      lastTotal.current = preview.totalDue
    },
    [editor, announce],
  )

  const preview = useInvoicePreview({
    workspaceId,
    body,
    signature,
    onError: handleStaleList,
    onData: handlePreviewData,
  })

  const [createIssues, setCreateIssues] = useState<{ signature: string | null; list: FieldIssue[] }>({
    signature: null,
    list: [],
  })
  const lineKeys = useMemo(() => doc.lines.map((line) => line.key), [doc.lines])
  // QA S5 (BUG-S5-024): number cells holding text that is not a number for them (`EditableNumber.commit`). They write
  // nothing into the document, so no check of `validateDoc` can see them — without this an invoice could be issued on
  // the last good number while the cell on screen said something else entirely.
  const [malformedFields, setMalformedFields] = useState<ReadonlyMap<string, string>>(() => new Map())
  const reportMalformed = useCallback((field: string, message: string | null) => {
    setMalformedFields((prev) => {
      if ((prev.get(field) ?? null) === message) return prev
      const next = new Map(prev)
      if (message === null) next.delete(field)
      else next.set(field, message)
      return next
    })
  }, [])
  const malformedIssues = useMemo<FieldIssue[]>(
    () => [...malformedFields].map(([field, message]) => ({ field, message, severity: "error" as const })),
    [malformedFields],
  )
  const serverCtx = { subtotal: formatSheetAmount(printedCurrency, localFigures.subtotal), amountExample }
  // What prints when a field is left blank (the agency's and the client's names) and the bank details: the same PDF font
  // check as typed text (W-01).
  const defaultIssues = printedDefaultIssues(doc, {
    issuerName: agencyName?.trim() || (preview.lastData?.defaultIssuerName ?? null),
    billToName: preview.lastData?.defaultBillToName ?? client.name,
    profile,
    currency: printedCurrency,
  })
  const allIssues = dedupeIssues(
    sortIssues(
      [
        ...malformedIssues,
        ...localIssues,
        ...defaultIssues,
        ...(preview.data ? previewIssues(preview.data.issues, lineKeys, serverCtx) : []),
        ...(preview.error ? errorFieldIssues(preview.error, lineKeys, serverCtx) : []),
        ...(createIssues.signature !== null && createIssues.signature === signature ? createIssues.list : []),
      ],
      lineKeys,
    ),
  )
  // A line just added (+ Add line) isn't flagged for its empty description until the user leaves that field or presses
  // Create: a red "Add a description." under a line the user is about to type into is noise.
  const [freshLines, setFreshLines] = useState<ReadonlySet<string>>(() => new Set())
  const isFreshLineIssue = (issue: FieldIssue) =>
    issue.severity === "error" &&
    issue.message === COPY.V02 &&
    doc.lines.some((line) => freshLines.has(line.key) && issue.field === lineField(line.key, "description"))
  const waitingIssues = allIssues.filter(isFreshLineIssue)
  const shownIssues = allIssues.filter((issue) => !isFreshLineIssue(issue))
  const issues = new Map<string, FieldIssue[]>()
  for (const issue of shownIssues) issues.set(issue.field, [...(issues.get(issue.field) ?? []), issue])
  const errorFields = [...new Set(shownIssues.filter((i) => i.severity === "error").map((i) => i.field))]
  const waitingLine = waitingIssues.length > 0 ? lineKeys.findIndex((key) => waitingIssues[0].field === lineField(key, "description")) : -1

  const serverFresh = preview.status === "fresh" && preview.data !== null
  const figures = serverFresh && preview.data ? serverFigures(preview.data, localFigures) : localFigures
  const mismatches = serverFresh ? figureMismatches(figures, localFigures, scale) : []
  const currency = serverFresh && preview.data?.currency != null ? preview.data.currency : printedCurrency
  // What a blank From name prints: issuer name = this sheet's edit > the agency's name (the billing profile has no issuer
  // name of its own) — the same rule as the server (InvoiceServiceImpl.writeBillingSnapshot).
  const defaultIssuerName = agencyName?.trim() || (preview.lastData?.defaultIssuerName ?? null)
  const issuerNamePending =
    !defaultIssuerName && !doc.issuer.name && (preview.status === "pending" || (data.profilesLoading || data.tasksLoading))

  useLayoutEffect(() => {
    latest.current = { doc, ctx: lineCtx, periods: data.periods }
    latestChrome.current = chromeCode
  })

  useEffect(() => {
    if (process.env.NODE_ENV === "development" && mismatches.length > 0) {
      console.warn("[invoice-editor] server and local figures differ", { server: figures, local: localFigures })
    }
  }, [mismatches.length, figures, localFigures])

  // ─── Modes, layout, focus ───

  const [mode, setMode] = useState<EditorMode>("edit")
  const [phoneTab, setPhoneTab] = useState<"invoice" | "settings" | "preview">("invoice")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [highlight, setHighlight] = useState<PanelSectionId | null>(null)
  const [creating, setCreating] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [pdfLoading, setPdfLoading] = useState(false)
  const creatingRef = useRef(false)
  /** One create at a time, from the click — not from step 4 (QA S5, BUG-S5-028). */
  const submitRef = useRef(false)
  const dragging = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const pendingSection = useRef<PanelSectionId | null>(null)
  const [focusTick, setFocusTick] = useState(0)

  const requestFocus = useCallback((field: string) => {
    pendingFocus.current = field
    setFocusTick((n) => n + 1)
  }, [])

  const openSection = useCallback(
    (section: PanelSectionId) => {
      pendingSection.current = section
      if (layout === "medium") setDrawerOpen(true)
      if (layout === "narrow") setPhoneTab("settings")
      setHighlight(section)
      setFocusTick((n) => n + 1)
    },
    [layout],
  )

  useEffect(() => {
    if (!highlight) return
    const timer = setTimeout(() => setHighlight(null), 1500)
    return () => clearTimeout(timer)
  }, [highlight])

  // Focus requests land once the element exists (a new line's description, the first field to fix, a panel section —
  // a drawer or tab renders a few frames later, so it is looked for again for a little while).
  useEffect(() => {
    if (focusTick === 0) return
    let frame = 0
    let tries = 0
    const byField = (scope: ParentNode, field: string) =>
      scope.querySelector<HTMLElement>(`[data-field="${field.replace(/["\\]/g, "\\$&")}"]`)
    const attempt = () => {
      const section = pendingSection.current
      if (section) {
        const el = document.getElementById(panelSectionId(section))
        if (el) {
          pendingSection.current = null
          el.scrollIntoView?.({ block: "nearest", behavior: "smooth" })
          const target =
            (pendingFocus.current && byField(el, pendingFocus.current)) ||
            el.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled]), [role='combobox'], [tabindex='0']")
          pendingFocus.current = null
          if (target) target.focus()
          else el.focus()
        }
      }
      const field = pendingSection.current ? null : pendingFocus.current
      if (field) {
        const el = byField(document, field)
        if (el) {
          pendingFocus.current = null
          el.scrollIntoView?.({ block: "nearest" })
          el.focus()
        }
      }
      tries += 1
      if ((pendingSection.current || pendingFocus.current) && tries < 12) frame = requestAnimationFrame(attempt)
    }
    frame = requestAnimationFrame(attempt)
    return () => cancelAnimationFrame(frame)
  }, [focusTick])

  // ─── Edits ───

  const label = (field: string) => COPY.hChange(FIELD_LABELS[field] ?? field)

  const focusAfterRemoval = useCallback(
    (index: number, lines: InvoiceDoc["lines"]) => {
      const rest = lines.filter((_, i) => i !== index)
      const next = rest[index] ?? rest[index - 1]
      requestFocus(next ? `lines.${next.key}.handle` : "addLine")
    },
    [requestFocus],
  )

  const actions: EditorActions = {
    setText: (field, value) => editor.commit(label(field), (d) => ({ ...d, [field]: value })),
    setParty: (party, key, value) =>
      editor.commit(label(`${party}.${key}`), (d) => ({ ...d, [party]: { ...d[party], [key]: value } })),
    setIssueDate: (iso) => editor.commit(label("issueDate"), (d) => ({ ...d, issueDate: iso })),
    setDue: (preset, customDate) =>
      editor.commit(label("dueDate"), (d) => ({ ...d, duePreset: preset, customDueDate: customDate ?? d.customDueDate })),
    setDiscount: (discountMode, value) =>
      editor.commit(label("discount"), (d) => ({ ...d, discountMode, discountValue: value })),
    setTax: (value) => editor.commit(label("tax"), (d) => ({ ...d, taxPercent: value })),
    updateLine: (key, patch, stepLabel) => editor.commit(stepLabel, (d) => updateLine(d, key, patch)),
    addLine: () => {
      if (doc.lines.length >= 200) return
      const key = newLineKey()
      // Under headings, a line added at the end goes under the last heading (where it prints).
      editor.commit(COPY.hAddLine, (d) =>
        insertLine(d, manualLine(key, d.headings ? (d.lines[d.lines.length - 1]?.groupLabel ?? "") : "")),
      )
      setFreshLines((prev) => new Set(prev).add(key))
      requestFocus(lineField(key, "description"))
    },
    addLineBelow: (below) => {
      const index = doc.lines.findIndex((line) => line.key === below)
      if (index < 0 || doc.lines.length >= 200) return
      const key = newLineKey()
      editor.commit(COPY.hAddLine, (d) => {
        const at = d.lines.findIndex((line) => line.key === below)
        return at < 0 ? d : insertLine(d, manualLine(key, d.lines[at].groupLabel), at + 1)
      })
      setFreshLines((prev) => new Set(prev).add(key))
      requestFocus(lineField(key, "description"))
    },
    renameHeading: (key, label) => editor.commit(COPY.hRenameHeading, (d) => renameHeading(d, key, label)),
    leaveLine: (key) =>
      setFreshLines((prev) => {
        if (!prev.has(key)) return prev
        const next = new Set(prev)
        next.delete(key)
        return next
      }),
    duplicateLine: (key) => {
      const original = doc.lines.find((line) => line.key === key)
      if (!original || doc.lines.length >= 200) return
      const newKey = newLineKey()
      editor.commit(COPY.hDuplicate, (d) => duplicateLine(d, key, newKey))
      if (original.kind !== "manual") showToast({ title: COPY.T03, description: COPY.T03b })
      requestFocus(lineField(newKey, "description"))
    },
    removeLine: (key) => {
      const index = doc.lines.findIndex((line) => line.key === key)
      if (index < 0) return
      const line = doc.lines[index]
      editor.commit(COPY.hRemoveLine(line.description.split("\n")[0] ?? ""), (d) => removeLine(d, key))
      focusAfterRemoval(index, doc.lines)
      showToast({
        title: COPY.T01,
        description: line.kind === "task" && line.source ? COPY.T02(line.source.title) : undefined,
        action: {
          label: COPY.undo,
          onClick: () => {
            editor.commit(COPY.hAddLine, (d) => {
              if (d.lines.some((l) => l.key === line.key)) return d
              if (line.kind === "task" && line.taskId && lineOfTask(d.lines, line.taskId)) return d
              return insertLine(d, line, Math.min(index, d.lines.length))
            })
            requestFocus(lineField(line.key, "description"))
          },
        },
      })
    },
    moveLine: (key, toIndex) => {
      const from = doc.lines.findIndex((line) => line.key === key)
      if (from < 0 || toIndex < 0 || toIndex >= doc.lines.length || toIndex === from) return
      const active = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.field : undefined
      editor.commit(COPY.hMoveLine, (d) => moveLine(d, key, toIndex))
      announce(COPY.A02(from + 1, toIndex + 1, doc.lines.length))
      if (active) requestFocus(active)
    },
    ungroupLine: (key) => editor.commit(COPY.hUngroup, (d) => ungroupLine(d, key)),
    resetTaskLine: (key, part) => {
      const line = doc.lines.find((l) => l.key === key)
      if (!line?.source) return
      const source = line.source
      editor.commit(label(part === "price" ? "unitPrice" : "description"), (d) =>
        updateLine(d, key, part === "price" ? { unitPrice: source.price ?? 0 } : { description: source.title }),
      )
    },
    rememberDuePreset: (preset) => {
      if (preset !== "custom") setDuePref(preset)
    },
    live: (update) => editor.amend(update),
    recordSince: (from, stepLabel) => editor.record(from, stepLabel),
    openSection,
    reportMalformed,
  }

  // Undo / Redo read the history as it is now: a toast's Undo is created before its own step reaches the history.
  const historyNow = useRef(history)
  useLayoutEffect(() => {
    historyNow.current = history
  })

  // A toast that offers to undo a step undoes THAT step only: it names it (`stepId`), and goes away as soon as another
  // step is newer (or the step was undone), so its Undo can never revert a later edit.
  const stepSeq = useRef(0)
  const newStepId = () => {
    stepSeq.current += 1
    return `step-${stepSeq.current}`
  }
  // Adjusted while rendering (not in an effect): the newest step changed, so the toasts bound to another step go now.
  const newestStepId = history.past[history.past.length - 1]?.id
  const [toastsSeenFor, setToastsSeenFor] = useState(newestStepId)
  if (toastsSeenFor !== newestStepId) {
    setToastsSeenFor(newestStepId)
    setToasts((prev) => {
      const next = prev.filter((t) => !t.stepId || t.stepId === newestStepId)
      return next.length === prev.length ? prev : next
    })
  }

  function undoStep(stepId: string) {
    if (historyNow.current.past[historyNow.current.past.length - 1]?.id === stepId) undo()
  }

  function undo() {
    const step = historyNow.current.past[historyNow.current.past.length - 1]
    if (!step) return
    editor.undo()
    announce(COPY.A05(step.label))
  }

  function redo() {
    const step = historyNow.current.future[0]
    if (!step) return
    editor.redo()
    announce(COPY.A06(step.label))
  }

  // ─── Panel ───

  const periodName = (filter: string | null) =>
    filter === "all"
      ? COPY.allPeriods
      : filter === "none"
        ? COPY.withoutPeriod
        : (filter && data.periods.findPeriod(filter)?.name) || "this period"

  const panelProps: PanelProps = {
    data,
    preview: preview.data ?? preview.lastData,
    highlight,
    unlinedCount: (() => {
      const unlined = preview.data?.unlinedTaskIds ?? []
      const grouped = new Set(doc.lines.flatMap((line) => (line.members ?? []).map((m) => m.taskId)))
      return unlined.filter((id) => !grouped.has(id)).length
    })(),
    onPeriodChange: (filter) => {
      if (filter === data.periodFilter) return
      const removed = doc.lines.filter((line) => line.kind !== "manual").length
      const old = periodName(data.periodFilter)
      const stepId = newStepId()
      editor.commit(COPY.hPeriod, (d) => switchPeriod(d, filter), { id: stepId })
      setListNotice(null)
      if (removed > 0) {
        showToast({
          title: COPY.T04(periodName(filter)),
          description: COPY.T04b(removed, old),
          action: { label: COPY.undo, onClick: () => undoStep(stepId) },
          stepId,
        })
      }
    },
    onToggleTask: (task, billed) =>
      editor.commit(COPY.hTasks, (d) => (billed ? addTask(d, task, lineCtx) : removeTasks(d, [task.id], scale))),
    onSetTasks: (tasks, billed) => editor.commit(COPY.hTasks, (d) => setTasksBilled(d, tasks, billed, lineCtx)),
    onGroupingChange: (grouping) => {
      setGroupingPref(grouping)
      const stepLabel =
        grouping === "lines"
          ? COPY.hGroup
          : grouping === "headings"
            ? COPY.hHeadings
            : doc.grouped
              ? COPY.hUngroup
              : COPY.hNoHeadings
      const stepId = newStepId()
      editor.commit(stepLabel, (d) => setGrouping(d, grouping, lineCtx), { id: stepId })
      if (grouping !== "off") {
        showToast({
          title: grouping === "lines" ? COPY.T05 : COPY.T06,
          action: { label: COPY.undo, onClick: () => undoStep(stepId) },
          stepId,
        })
      }
    },
    onProfileChange: (id) => editor.commit(label("billingProfileId"), (d) => ({ ...d, billingProfileId: id })),
    onProfilesChange: (next) => {
      data.setProfiles(next)
      pickDefaultProfile(next)
    },
    onCurrencyChange: (code) =>
      editor.commit(label("currency"), (d) => ({ ...d, currency: code === profileCurrencyCode(profile) ? "" : code })),
    onDepositChange: (patch) => editor.commit(label("deposit"), (d) => ({ ...d, ...patch })),
    onSendChange: (patch) => {
      if (patch.sendEmail !== undefined) setSendPref(patch.sendEmail ? "on" : "off")
      editor.commit(label("send"), (d) => ({
        ...d,
        ...(patch.sendEmail !== undefined ? { sendEmail: patch.sendEmail } : {}),
        ...(patch.sendTo !== undefined ? { sendTo: patch.sendTo, sendToEdited: true } : {}),
      }))
    },
  }

  // ─── Blockers and Create ───

  const sendTo = effectiveSendTo(doc).trim()
  const loading = data.profilesLoading || (data.tasksLoading && !data.tasksError && !onlyManualLines)
  const hasProfile = profile !== null
  const blocker: { code: string; message: string } | null = loading
    ? { code: "B01", message: COPY.B01 }
    : data.tasksError && !onlyManualLines
      ? { code: "B01", message: data.tasksError.message }
    : !hasProfile
      ? { code: "B02", message: COPY.B02 }
      : doc.lines.length === 0
        ? { code: "B03", message: COPY.B03 }
        : errorFields.length > 0
          ? { code: "B04", message: COPY.B04(errorFields.length) }
          : waitingLine >= 0
            ? { code: "B08", message: COPY.B08(waitingLine + 1) }
          : doc.sendEmail && !sendTo
            ? { code: "B05", message: COPY.B05 }
            : preview.status === "error"
              ? { code: "B06", message: COPY.B06 }
              : preview.status === "pending" || preview.status === "stale" || preview.status === "idle"
                ? { code: "B07", message: COPY.B07 }
                : null
  const softBlocker = blocker?.code === "B07"
  const primaryState: PrimaryState = creating
    ? "creating"
    : waiting || softBlocker
      ? "checking"
      : blocker
        ? "blocked"
        : "ready"

  const waitingField = waitingIssues[0]?.field ?? null
  const latestCreate = useRef({ blocker, errorFields, waitingField, body, signature, preview, profile })
  useLayoutEffect(() => {
    latestCreate.current = { blocker, errorFields, waitingField, body, signature, preview, profile }
  })

  function showBlockers() {
    const { blocker: current, errorFields: fields, waitingField: waiting } = latestCreate.current
    if (!current) return
    // Create was pressed: every problem shows now, the new lines' empty descriptions too.
    setFreshLines((prev) => (prev.size === 0 ? prev : new Set()))
    announceAlert(current.message)
    switch (current.code) {
      case "B08":
        if (layout === "narrow") setPhoneTab("invoice")
        if (layout !== "narrow" && mode === "preview") setMode("edit")
        if (waiting) requestFocus(waiting)
        break
      case "B02":
        openSection("payment")
        break
      case "B03":
        requestFocus("addLine")
        break
      case "B04": {
        const first = fields[0]
        if (!first) break
        if (["billingProfileId", "currency"].includes(first)) openSection("payment")
        else if (first === "taskIds") openSection("tasks")
        else if (first === "deposit") {
          pendingFocus.current = "deposit"
          openSection("deposit")
        } else if (first === "sendTo") {
          pendingFocus.current = "sendTo"
          openSection("send")
        } else {
          if (layout === "narrow") setPhoneTab("invoice")
          if (layout !== "narrow" && mode === "preview") setMode("edit")
          requestFocus(first)
        }
        break
      }
      case "B05":
        pendingFocus.current = "sendTo"
        openSection("send")
        break
      default:
        break
    }
  }

  const idempotency = useRef<{ signature: string; key: string } | null>(null)

  async function handleCreate() {
    if (creatingRef.current || submitRef.current) return
    // QA S5 (BUG-S5-028): claimed BEFORE the first await. `creatingRef` is only set in step 4, after a blur, a tick and
    // the preview flush, so a double-click used to send TWO creates — both reusing the same idempotency key (the second
    // read the key the first had just stored), so the server rightly answered with the SAME invoice twice and the list
    // grew two rows for it (React: "two children with the same key"). One invoice existed all along; the second row
    // only went away on reload.
    submitRef.current = true
    try {
      await createOnce()
    } finally {
      submitRef.current = false
    }
  }

  async function createOnce() {
    // 1. The field being typed in commits first — wherever it is: the settings drawer (768-1279 px) and the paper's
    //    popovers are portals outside this root, and their keys still reach it (Ctrl/Cmd+Enter in "Send to").
    const active = document.activeElement
    const inEditor = active instanceof HTMLElement && (rootRef.current?.contains(active) || isTextField(active))
    if (inEditor && active !== document.body) active.blur()
    await nextTick()
    // 2. Anything to fix?
    const first = latestCreate.current
    if (first.blocker && first.blocker.code !== "B07") {
      showBlockers()
      primaryRef.current?.focus()
      return
    }
    // 3. The server's figures for exactly this body.
    setWaiting(true)
    const result = await withTimeout(first.preview.flush(), 5000)
    await nextTick()
    setWaiting(false)
    const now = latestCreate.current
    if (!now.body || !now.signature || !result || !result.ok || result.signature !== now.signature) {
      showBlockers()
      return
    }
    if ((result.data.issues ?? []).length > 0) {
      await nextTick()
      showBlockers()
      return
    }
    // 4. Create, with one key per click — reused when this same body is sent again after a failure.
    const key =
      idempotency.current?.signature === now.signature ? idempotency.current.key : newIdempotencyKey()
    idempotency.current = { signature: now.signature, key }
    creatingRef.current = true
    setCreating(true)
    setCreateError(null)
    try {
      const { data: invoice } = await createInvoice(workspaceId, now.body, key)
      // The draft goes before the editor closes (and this editor never writes it again).
      draft.clear()
      const pdfSource: InvoicePdfSource | null =
        invoice.items && invoice.items.length > 0
          ? null
          : now.profile
            ? { items: result.data.items, subtotal: result.data.subtotalAmount, billing: now.profile }
            : null
      onCreated(invoice, pdfSource)
      const amount = formatMoney(invoice.totalDue, chromeCode)
      toast.add({
        type: "success",
        title: COPY.S01(invoice.invoiceNumber),
        description: now.body.clientEmail ? COPY.S01c(amount, now.body.clientEmail) : COPY.S01b(amount),
        ...(onViewInvoice
          ? { actionProps: { children: COPY.viewInvoice, onClick: () => onViewInvoice(invoice.id) } }
          : {}),
      })
      idempotency.current = null
      onOpenChange(false)
    } catch (err) {
      creatingRef.current = false
      setCreating(false)
      const code = apiErrorCode(err)
      // A key refused for another body (1634) is spent; anything else may be retried with it.
      if (code === 1634) idempotency.current = null
      if (handleStaleList(err)) {
        announceAlert(COPY.N01[code ?? 0] ?? COPY.createFailed)
        return
      }
      if (code === BILLING_FEATURE_NOT_IN_PLAN) {
        setNotInPlan(true)
        return
      }
      const fieldIssues = errorFieldIssues(err, lineKeys, serverCtx)
      if (code === 1629 && !fieldIssues.some((i) => i.field === "invoiceNumber")) {
        fieldIssues.push({ field: "invoiceNumber", message: COPY.V14, severity: "error" })
      }
      if (fieldIssues.length > 0) {
        setCreateIssues({ signature: now.signature, list: fieldIssues })
        announceAlert(fieldIssues[0].message)
        requestFocus(fieldIssues[0].field)
        return
      }
      const message = code === 1628 ? COPY.E05 : invoiceErrorMessage(err, COPY.createFailed)
      setCreateError(message)
      announceAlert(message)
      requestAnimationFrame(() => createErrorRef.current?.focus())
    }
  }

  // ─── Closing ───

  function closeEditor() {
    draft.flush()
    onOpenChange(false)
  }

  function requestClose() {
    if (creatingRef.current) return
    if (history.dirty) setConfirmOpen(true)
    else closeEditor()
  }

  function handleEscape(event: Event | undefined) {
    if (event?.defaultPrevented || dragging.current || confirmOpen || creatingRef.current) return
    const active = document.activeElement
    if (active instanceof HTMLElement && active.dataset.editable === "true") {
      // Layer 1 (the second Esc in a field): leave it.
      active.blur()
      paperRegion.current?.focus()
      return
    }
    if (layout === "narrow" && phoneTab !== "invoice") {
      setPhoneTab("invoice")
      return
    }
    if (mode === "preview") {
      setMode("edit")
      announce(COPY.A07)
      return
    }
    requestClose()
  }

  const closeHandler = useRef<CloseRequest>(() => {})
  useLayoutEffect(() => {
    closeHandler.current = (reason, event) => {
      if (reason === "escape-key") handleEscape(event)
      else requestClose()
    }
  })
  useLayoutEffect(() => {
    closeRequestRef.current = (reason, event) => closeHandler.current(reason, event)
    return () => {
      closeRequestRef.current = null
    }
  }, [closeRequestRef])

  // Phone (UX-SPEC §15.4): the system back gesture is a guarded close. Opening pushes a history entry (same URL — the
  // Next router keeps its own state on it); Back pops it and asks first when there are changes; Keep editing pushes it
  // again; a normal close pops it. The push waits a tick so a dev double-mount never pushes (and pops) twice.
  const backEntry = useRef(false)
  const backHandler = useRef<() => void>(() => {})
  const armBack = useCallback(() => {
    if (backEntry.current || typeof window === "undefined") return
    window.history.pushState({ htInvoiceEditor: true }, "")
    backEntry.current = true
  }, [])
  useLayoutEffect(() => {
    backHandler.current = () => {
      if (creatingRef.current) {
        armBack()
        return
      }
      if (history.dirty) setConfirmOpen(true)
      else closeEditor()
    }
  })
  useEffect(() => {
    if (layout !== "narrow" || typeof window === "undefined") return
    const timer = setTimeout(armBack, 0)
    const onPopState = () => {
      if (!backEntry.current) return
      backEntry.current = false
      backHandler.current()
    }
    window.addEventListener("popstate", onPopState)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("popstate", onPopState)
      if (backEntry.current) {
        backEntry.current = false
        window.history.back()
      }
    }
  }, [layout, armBack])

  useEffect(() => {
    if (!history.dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [history.dirty])

  function discardDraft() {
    draft.discard()
    setRestored(false)
    setDraftDropped(0)
    const defaultFilter = invoicePeriodFilter(null, data.periods)
    const fresh: InvoiceDoc = { ...initial.base, pendingAutoFill: true }
    // Undoable, but clean: the fresh sheet is nothing to save or to ask about on close (until the next real edit).
    editor.commit(
      COPY.hDiscard,
      () => (data.tasks && defaultFilter === data.periodFilter ? autoFill(fresh, data.tasks, lineCtx) : fresh),
      { clean: true },
    )
  }

  // ─── Keyboard ───

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // "Close without creating the invoice?" is a portal of this tree: its keys bubble here, but Ctrl/Cmd+Enter there must
    // never create the invoice being abandoned, nor Ctrl/Cmd+Z change the sheet behind it.
    if (confirmOpen) return
    const mod = event.ctrlKey || event.metaKey
    if (mod && event.key === "Enter") {
      event.preventDefault()
      void handleCreate()
      return
    }
    if (isTextField(event.target)) return
    const key = event.key.toLowerCase()
    if (mod && !event.shiftKey && key === "z") {
      event.preventDefault()
      undo()
    } else if ((mod && event.shiftKey && key === "z") || (event.ctrlKey && !event.shiftKey && key === "y")) {
      event.preventDefault()
      redo()
    } else if (event.key === "?" && !mod) {
      event.preventDefault()
      setShortcutsOpen(true)
    }
  }

  // ─── PDF preview (opens in a new tab) ───

  async function openPdfPreview() {
    if (!body || pdfLoading) return
    const tab = window.open("about:blank", "_blank")
    setPdfLoading(true)
    try {
      const blob = await previewInvoicePdf(workspaceId, body)
      const url = URL.createObjectURL(blob)
      if (tab) tab.location.href = url
      else {
        const link = document.createElement("a")
        link.href = url
        link.download = "invoice-preview.pdf"
        document.body.appendChild(link)
        link.click()
        link.remove()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      tab?.close()
      showToast({ title: COPY.pdfPreviewError })
    } finally {
      setPdfLoading(false)
    }
  }

  // ─── Canvas zoom ───

  const canvasRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const [canvasWidth, setCanvasWidth] = useState(0)
  const [sheetHeight, setSheetHeight] = useState<number | null>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const sheet = sheetRef.current
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === canvas) setCanvasWidth(entry.contentRect.width)
        if (entry.target === sheet) setSheetHeight((entry.target as HTMLElement).offsetHeight)
      }
    })
    if (canvas) observer.observe(canvas)
    if (sheet) observer.observe(sheet)
    return () => observer.disconnect()
  }, [layout, phoneTab, notInPlan])
  const paperScale = zoomScale(zoom, canvasWidth)

  // ─── Render ───

  const nothingLeft =
    !data.showPeriodPicker || data.periodFilter === "all"
      ? `Nothing left to invoice for ${client.name}.`
      : data.periodFilter === "none"
        ? `Nothing left to invoice for ${client.name} without a period.`
        : `Nothing left to invoice for ${client.name} in ${data.periods.findPeriod(data.periodFilter ?? "")?.name ?? "this period"}.`

  const context: EditorContextValue = {
    client,
    workspaceId,
    doc,
    figures,
    localFigures,
    serverFresh,
    mismatches,
    depositBalanceNow: serverFresh ? (preview.data?.currentDepositBalance ?? null) : null,
    previewStatus: preview.status,
    retryPreview: preview.retry,
    currency,
    currencyCode: typingCode,
    scale,
    issues,
    defaults: { issuerName: defaultIssuerName, billToName: preview.lastData?.defaultBillToName ?? client.name },
    issuerNamePending,
    profile,
    profilesLoading: data.profilesLoading,
    tasks: data.tasks,
    tasksLoading: data.tasksLoading && !data.tasksError,
    nothingLeft,
    creating,
    actions,
    announce,
    requestFocus,
    paperScale,
    setDragging: (value) => {
      dragging.current = value
    },
  }

  const totalDueText = formatMoney(figures.totalDue, chromeCode)
  const checkStatus =
    preview.status === "pending" || preview.status === "stale"
      ? COPY.checking
      : preview.status === "fresh"
        ? mismatches.length > 0
          ? COPY.differs
          : COPY.checked
        : preview.status === "error"
          ? COPY.checkFailed
          : null
  const attention = sectionsNeedingAttention(issues)

  const notices = (
    <div className="flex flex-col gap-2 empty:hidden">
      {restored && <DraftRestoredNotice onDiscard={discardDraft} />}
      {draftDropped > 0 && (
        <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {COPY.N02(draftDropped)}
        </p>
      )}
      {listNotice && (
        <p role="status" className="text-sm text-destructive">
          {listNotice}
        </p>
      )}
      {createError && (
        <div ref={createErrorRef} tabIndex={-1} className="outline-none">
          <FormAlert variant="error">{createError}</FormAlert>
        </div>
      )}
    </div>
  )

  // Not sticky: an information line that scrolls away with the page, like the first-use hint.
  const prefill = initial.prefill
  const prefillLine =
    prefillNotice && prefill ? (
      <div
        role="status"
        className="mx-auto flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground shadow-sm"
      >
        <History className="size-3.5 shrink-0 text-primary-ink" aria-hidden />
        <span className="min-w-0 flex-1">
          {COPY.prefillNotice(
            prefill.invoiceNumber,
            prefillFields(prefill).map((f) => COPY.prefillFieldNames[f]),
          )}
        </span>
        <span className="flex gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              editor.commit(COPY.hClearPrefill, (d) => clearPrefill(d, prefill))
              setPrefillNotice(false)
            }}
          >
            {COPY.prefillClear}
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setPrefillNotice(false)}>
            {COPY.coachHintDismiss}
          </Button>
        </span>
      </div>
    ) : null

  const sheetCanvas = (paperMode: EditorMode) => (
    <div ref={canvasRef} className="relative min-h-0 flex-1 overflow-auto bg-muted" data-canvas>
      <div className="sticky top-0 z-20 flex flex-col gap-2 px-4 pt-3 empty:hidden">
        {notices}
        {paperMode === "preview" && (
          <div className="mx-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1">
            <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground shadow-sm">
              <span>{COPY.P01(client.name)}</span>
              <Button
                variant="link"
                size="xs"
                className="h-auto px-0"
                onClick={() => {
                  if (layout === "narrow") setPhoneTab("invoice")
                  else setMode("edit")
                  announce(COPY.A07)
                }}
              >
                {COPY.backToEditing}
              </Button>
            </div>
            {/* The phone has no zoom in its toolbar: the Preview tab carries it (Fit width, up to 200%). */}
            {layout === "narrow" && (
              <div className="rounded-full border border-border bg-card px-1 py-0.5 shadow-sm">
                <ZoomControl zoom={zoom} onZoomChange={setZoom} canvasWidth={canvasWidth} />
              </div>
            )}
          </div>
        )}
      </div>
      {/* The first-use hint scrolls away with the page (only notices and the Preview pill stay on top of it). */}
      {paperMode === "edit" && prefillLine && <div className="mt-3 px-4">{prefillLine}</div>}
      {paperMode === "edit" && hintPref === "show" && (
        <div className="mx-auto mt-3 flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs text-foreground shadow-sm">
          <Lightbulb className="size-3.5 shrink-0 text-primary-ink" aria-hidden />
          <span>{COPY.coachHint}</span>
          <Button variant="ghost" size="xs" onClick={() => setHintPref("hidden")}>
            {COPY.coachHintDismiss}
          </Button>
        </div>
      )}
      <div className="flex justify-center-safe px-4 py-6 md:px-8">
        <div
          ref={paperRegion}
          tabIndex={-1}
          aria-label={paperMode === "edit" ? COPY.dialogDescription(client.name) : undefined}
          className="outline-none"
          style={{ width: PAPER.width * paperScale, height: sheetHeight !== null ? sheetHeight * paperScale : undefined }}
        >
          <div
            ref={sheetRef}
            inert={creating}
            className={cn("origin-top-left", creating && "opacity-70")}
            style={{ width: PAPER.width, transform: paperScale === 1 ? undefined : `scale(${paperScale})` }}
          >
            <InvoicePaper mode={paperMode} layout="sheet" />
          </div>
        </div>
      </div>
    </div>
  )

  if (notInPlan || data.profilesError?.notInPlan || data.tasksError?.notInPlan) {
    return (
      <div className="flex min-h-0 flex-1 flex-col" ref={rootRef}>
        <EditorToolbar
          clientName={client.name}
          layout={layout === "narrow" ? "narrow" : "medium"}
          mode="edit"
          onModeChange={() => {}}
          canUndo={false}
          canRedo={false}
          onUndo={() => {}}
          onRedo={() => {}}
          zoom={zoom}
          onZoomChange={setZoom}
          canvasWidth={canvasWidth}
          draftSaved={false}
          settingsAttention={0}
          onOpenSettings={() => {}}
          shortcutsOpen={false}
          onShortcutsOpenChange={() => {}}
          onOpenPdf={null}
          pdfLoading={false}
          onClose={() => onOpenChange(false)}
          mod={mod}
          closeDisabled={false}
        />
        <div className="flex flex-1 items-center justify-center bg-muted p-6" ref={paperRegion} tabIndex={-1}>
          <Empty>
            <EmptyHeader>
              <EmptyMedia>
                <Receipt className="size-8 text-muted-foreground" />
              </EmptyMedia>
              <EmptyTitle>{COPY.E06}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Link href="/dashboard/settings/billing" className={buttonVariants({ variant: "outline" })}>
                {COPY.seePlans}
              </Link>
            </EmptyContent>
          </Empty>
        </div>
        <ActionBar
          layout={layout}
          closeOnly
          lineCount={0}
          totalDue=""
          checkStatus={null}
          onRetryCheck={null}
          sendStatus=""
          blocker={null}
          state="blocked"
          sending={false}
          onPrimary={() => {}}
          onCancel={() => onOpenChange(false)}
          onBlockerClick={() => {}}
          mod={mod}
        />
      </div>
    )
  }

  const panel = <EditorSidePanel {...panelProps} />

  return (
    <EditorProvider value={context}>
      <div ref={rootRef} className="relative flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
        <EditorToolbar
          clientName={client.name}
          layout={layout}
          mode={mode}
          onModeChange={(next) => {
            setMode(next)
            if (next === "edit") announce(COPY.A07)
          }}
          canUndo={editor.canUndo}
          canRedo={editor.canRedo}
          onUndo={undo}
          onRedo={redo}
          zoom={zoom}
          onZoomChange={setZoom}
          canvasWidth={canvasWidth}
          draftSaved={history.dirty && draftKey !== null}
          settingsAttention={attention}
          onOpenSettings={() => setDrawerOpen(true)}
          shortcutsOpen={shortcutsOpen}
          onShortcutsOpenChange={setShortcutsOpen}
          onOpenPdf={body ? () => void openPdfPreview() : null}
          pdfLoading={pdfLoading}
          onClose={requestClose}
          mod={mod}
          closeDisabled={creating}
        />

        {layout === "narrow" && (
          <div role="tablist" aria-label={COPY.modeGroup} className="flex shrink-0 gap-1 border-b border-border bg-card px-2 py-1.5">
            {(
              [
                ["invoice", COPY.tabInvoice],
                ["settings", COPY.tabSettings],
                ["preview", COPY.tabPreview],
              ] as const
            ).map(([tab, text]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={phoneTab === tab}
                onClick={() => setPhoneTab(tab)}
                className={cn(
                  "relative h-10 flex-1 rounded-lg text-sm font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  // The shared selected look (D12): never a lime fill, plus an inset ring that isn't colour alone.
                  phoneTab === tab ? SEGMENT_SELECTED_CLASS : "text-muted-foreground hover:text-foreground",
                )}
              >
                {text}
                {tab === "settings" && attention > 0 && (
                  <>
                    <span className="absolute top-2 right-3 size-1.5 rounded-full bg-destructive" aria-hidden />
                    <span className="sr-only">{COPY.needAttention(attention)}</span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          {layout === "narrow" ? (
            phoneTab === "invoice" ? (
              <div className="min-h-0 flex-1 overflow-y-auto bg-muted px-3 py-3" ref={canvasRef}>
                <div className="mb-3 flex flex-col gap-2 empty:hidden">
                  {notices}
                  {prefillLine}
                </div>
                <div ref={paperRegion} tabIndex={-1} className="outline-none" inert={creating}>
                  <InvoicePaper mode="edit" layout="stacked" />
                </div>
              </div>
            ) : phoneTab === "settings" ? (
              <aside aria-label={COPY.aPanel} className="min-h-0 flex-1 overflow-y-auto bg-card">
                {panel}
              </aside>
            ) : (
              sheetCanvas("preview")
            )
          ) : (
            <>
              {sheetCanvas(mode)}
              {layout === "wide" ? (
                <aside aria-label={COPY.aPanel} className="w-[360px] shrink-0 overflow-y-auto border-l border-border bg-card">
                  {panel}
                </aside>
              ) : (
                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <SheetContent side="right" className="w-[22rem] gap-0 overflow-y-auto p-0 sm:max-w-[22rem]">
                    <SheetTitle className="px-4 pt-4 text-base font-semibold">{COPY.settings}</SheetTitle>
                    <aside aria-label={COPY.aPanel}>{panel}</aside>
                  </SheetContent>
                </Sheet>
              )}
            </>
          )}
          <EditorToasts items={toasts} onDismiss={dismissToast} />
        </div>

        <ActionBar
          ref={primaryRef}
          layout={layout}
          lineCount={doc.lines.length}
          totalDue={totalDueText}
          checkStatus={checkStatus}
          onRetryCheck={preview.status === "error" ? preview.retry : null}
          sendStatus={doc.sendEmail && sendTo ? COPY.willEmail(sendTo) : COPY.notEmailed}
          blocker={blocker && !softBlocker && !creating ? blocker.message : null}
          state={primaryState}
          sending={doc.sendEmail}
          onPrimary={() => {
            if (primaryState === "blocked") showBlockers()
            else void handleCreate()
          }}
          onCancel={requestClose}
          onBlockerClick={showBlockers}
          mod={mod}
        />

        <LeaveConfirmDialog
          open={confirmOpen}
          onKeepEditing={() => {
            setConfirmOpen(false)
            // The back gesture spent the history entry: put it back so the next Back asks again.
            if (layout === "narrow") armBack()
          }}
          onClose={() => {
            setConfirmOpen(false)
            closeEditor()
          }}
        />
        <LiveRegions polite={polite} assertive={assertive} />
      </div>
    </EditorProvider>
  )
}
