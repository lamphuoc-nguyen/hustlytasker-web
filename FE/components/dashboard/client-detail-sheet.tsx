"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
  Download,
  ExternalLink,
  Film,
  Link2,
  ListChecks,
  Receipt,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { canManageWorkspace, canSeeMoney } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { formatInvoiceTotal, formatUsd } from "@/lib/format-money"
import { looksLikeVideoLink } from "@/lib/video-preview"
import { formatDateLabel } from "@/lib/format-invitation"
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES, TERMINAL_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
import {
  PAYROLL_PERIOD_ALL,
  PAYROLL_PERIOD_NONE,
  generateInvoicePdf,
  getClientInvoices,
  getTask,
  getTasks,
  renameClient,
  voidInvoice,
} from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import type {
  ClientResponse,
  InvoiceResponse,
  TaskListItemResponse,
  TaskResponse,
} from "@/lib/api"
import { TierBadge, avatarStyle } from "@/components/dashboard/client-tier"
import ClientPaymentsPanel from "@/components/dashboard/client-payments-panel"
import {
  CreateInvoiceDialog,
  formatInvoiceStatus,
  type InvoicePdfSource,
} from "@/components/dashboard/client/create-invoice-dialog"
import { ShareClientLinkDialog } from "@/components/dashboard/client/share-client-link-dialog"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { ClientContactsSection } from "@/components/dashboard/client-contacts/client-contacts-section"
import { EmptyInvoicesIllustration } from "@/components/dashboard/empty-invoices-illustration"
import { EmptyRecentTasksIllustration } from "@/components/dashboard/empty-recent-tasks-illustration"
import { Rating } from "@/components/reui/rating"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/components/ui/toast"
import { formatDeadlineWith, hasDeadline } from "@/lib/deadline"

/** "Sep 22, 2026" — the same style as formatDateLabel, the deadline in the viewer's zone (all day: its own date). */
const DATE_LABEL_FORMAT: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }

function StatTile({
  label,
  value,
  sub,
}: {
  label: string
  value: React.ReactNode
  sub?: string
}) {
  return (
    <div className="rounded-lg border border-border p-3.5">
      <div className="text-xs text-primary-ink">{label}</div>
      <p className="mt-1.5 text-xl font-bold text-foreground">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

function Panel({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-primary-ink uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  )
}



interface ClientDetailSheetProps {
  client: ClientResponse | null
  onOpenChange: (open: boolean) => void
  workspaceId: string
  /** Opens the full task detail sheet elsewhere in the tree — this component doesn't own that UI. */
  onOpenTask?: (taskId: string) => void
  /**
   * Called with the updated client after a successful rename or requests
   * toggle — this component only ever renders whatever `client` prop it's
   * given, so the caller (which owns that state, e.g. to also refresh the
   * underlying clients list) is what actually makes the change show up.
   */
  onUpdated?: (updated: ClientResponse) => void
}

const TASKS_PAGE_SIZE = 200

/**
 * Payroll period round C — the Billing history's period filter: "all", "none" (invoices without a period) or a period
 * id. Applied here, over the client's whole invoice list, because the payments panel below needs every invoice.
 */
export function invoicesInPeriod<T extends Pick<InvoiceResponse, "payrollPeriodId">>(invoices: T[], period: string): T[] {
  if (period === PAYROLL_PERIOD_ALL) return invoices
  if (period === PAYROLL_PERIOD_NONE) return invoices.filter((invoice) => !invoice.payrollPeriodId)
  return invoices.filter((invoice) => invoice.payrollPeriodId === period)
}

/**
 * The agency (team) a workspace belongs to, by name — what a new invoice's From block opens with (owner decision
 * 2026-10-20). The workspace's own team when the folder list names it, else the active team; null when unknown.
 */
export function agencyNameFor(
  workspaceId: string,
  context: {
    profile?: { id: string; name: string } | null
    profiles?: { id: string; name: string }[] | null
    workspaces?: { id: string; profileId: string | null }[] | null
  },
): string | null {
  const profileId = context.workspaces?.find((folder) => folder.id === workspaceId)?.profileId
  const owner = (profileId && context.profiles?.find((team) => team.id === profileId)) || context.profile
  return owner?.name?.trim() || null
}

export default function ClientDetailSheet(props: ClientDetailSheetProps) {
  const { access, workspaceRole, profile, profiles, workspaces } = useActiveWorkspace()
  const canViewFinance = canManageWorkspace(workspaceRole) && canSeeMoney(access)
  const agencyName = agencyNameFor(props.workspaceId, { profile, profiles, workspaces })
  return (
    <ClientDetailContent
      key={`${props.workspaceId}:${props.client?.id}:${canViewFinance}`}
      {...props}
      canViewFinance={canViewFinance}
      agencyName={agencyName}
    />
  )
}

function ClientDetailContent({
  client,
  onOpenChange,
  workspaceId,
  onOpenTask,
  onUpdated,
  canViewFinance,
  agencyName,
}: ClientDetailSheetProps & { canViewFinance: boolean; agencyName: string | null }) {
  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Delivery links (needed for the video badge below) only live on the full
  // `TaskResponse`, not the `TaskListItemResponse` rows GET /tasks returns —
  // fetched separately, and only for the handful of tasks actually shown.
  const [taskDetails, setTaskDetails] = useState<Record<string, TaskResponse>>({})

  const [invoices, setInvoices] = useState<InvoiceResponse[] | null>(null)
  const [invoicesError, setInvoicesError] = useState<string | null>(null)
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null)
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false)
  const [shareDialogOpen, setShareDialogOpen] = useState(false)
  const [pdfSources, setPdfSources] = useState<Record<string, InvoicePdfSource>>({})
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null)
  // Invoice editor: "View invoice" in the create toast rings the new row for a moment.
  const [highlightedInvoiceId, setHighlightedInvoiceId] = useState<string | null>(null)
  // Payroll period round C — which period's invoices the Billing history lists.
  const [invoicePeriod, setInvoicePeriod] = useState<string>(PAYROLL_PERIOD_ALL)
  const periods = usePayrollPeriods(workspaceId, { enabled: client !== null && canViewFinance })

  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState("")
  const [savingName, setSavingName] = useState(false)
  const nameMeasureRef = useRef<HTMLSpanElement>(null)
  const [nameInputWidth, setNameInputWidth] = useState(0)

  // Size the name <input> to exactly fit its text — same trick
  // task-detail-modal.tsx's title editor uses (measure the same text in an
  // offscreen span using the input's own font; `size`/ch-based widths don't
  // match a proportional bold font, and CSS `field-sizing` reserves extra
  // caret space we don't want here).
  useLayoutEffect(() => {
    if (editingName && nameMeasureRef.current) {
      setNameInputWidth(nameMeasureRef.current.offsetWidth)
    }
  }, [editingName, nameDraft])

  // Reset per-client state (and refetch) the moment the sheet points at a
  // different client — render-time adjustment, same pattern task-detail-modal
  // uses for `resetForTaskId`, so it commits before this render paints
  // instead of flashing the previous client's data for a frame.
  const [loadedFor, setLoadedFor] = useState<number | null>(null)
  if (client && loadedFor !== client.id) {
    setLoadedFor(client.id)
    setInvoices(null)
    setInvoicesError(null)
    setConfirmVoidId(null)
    setInvoicePeriod(PAYROLL_PERIOD_ALL)
    setInvoiceDialogOpen(false)
    setShareDialogOpen(false)
    setPdfSources({})
    setHighlightedInvoiceId(null)
    setEditingName(false)
    setTaskDetails({})
    setLoading(true)
    setError(null)
    // There's no `?clientId=` filter on GET /tasks yet, so this pulls a
    // page of the workspace's tasks and filters client-side below. Fine at
    // today's task volumes; a real filter param would make this exact.
    getTasks(workspaceId, { size: TASKS_PAGE_SIZE })
      .then((res) => setTasks(res.data.content))
      .catch((err) => setError(apiErrorMessage(err, "Failed to load tasks.")))
      .finally(() => setLoading(false))
    if (canViewFinance) getClientInvoices(workspaceId, client.id)
      .then((res) => setInvoices(res.data))
      .catch((err) => setInvoicesError(apiErrorMessage(err, "Failed to load invoices.")))
  }

  const clientTasks = useMemo(
    () => (client ? tasks.filter((t) => t.clientId === client.id) : []),
    [tasks, client]
  )
  const recentTasks = useMemo(
    () =>
      [...clientTasks]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 8),
    [clientTasks]
  )
  const activeTasks = clientTasks.filter(
    (t) => !isKnownTaskStatus(t.status) || !TERMINAL_STATUSES.includes(t.status)
  ).length
  const completedTasks = clientTasks.filter((t) => t.status === "Hoàn tất").length
  const sortedInvoices = useMemo(
    () =>
      invoices
        ? [...invoices].sort((a, b) => new Date(b.issueDate).getTime() - new Date(a.issueDate).getTime())
        : null,
    [invoices]
  )
  const shownInvoices = useMemo(
    () => (sortedInvoices ? invoicesInPeriod(sortedInvoices, invoicePeriod) : null),
    [sortedInvoices, invoicePeriod]
  )
  // The filter shows once the workspace has a period and the client has an invoice (or a filter is on).
  const showInvoicePeriodFilter =
    periods.periods.length > 0 &&
    ((sortedInvoices?.length ?? 0) > 0 || invoicePeriod !== PAYROLL_PERIOD_ALL)
  const invoicePeriodLabel =
    invoicePeriod === PAYROLL_PERIOD_NONE
      ? "without a period"
      : `in ${periods.findPeriod(invoicePeriod)?.name ?? "this period"}`

  // The client the sheet shows now, for reads that finish after it moved on (effects and handlers only).
  const shownClientId = useRef<number | null>(null)
  useEffect(() => {
    shownClientId.current = client?.id ?? null
  }, [client?.id])

  /**
   * QA VQ-02 — an invoice's status follows its payments on the server: PAID only once they add up to its total due,
   * back to SENT when one is deleted. So after a payment changes, the list is read again rather than patched here.
   */
  async function reloadInvoices(): Promise<InvoiceResponse[] | null> {
    if (!client || !canViewFinance) return null
    const clientId = client.id
    try {
      const { data } = await getClientInvoices(workspaceId, clientId)
      if (shownClientId.current !== clientId) return null
      setInvoices(data)
      return data
    } catch {
      return null
    }
  }

  async function handleVoidInvoice(invoice: InvoiceResponse) {
    setVoidingId(invoice.id)
    try {
      const { data } = await voidInvoice(workspaceId, invoice.id)
      setInvoices((prev) => prev?.map((i) => (i.id === data.id ? data : i)) ?? prev)
      toast.add({
        type: "success",
        title: `Invoice ${invoice.invoiceNumber} voided`,
        description: "Its tasks can be billed again and any deposit it used was refunded.",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't void the invoice",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setVoidingId(null)
      setConfirmVoidId(null)
    }
  }

  useEffect(() => {
    if (!highlightedInvoiceId) return
    const timer = setTimeout(() => setHighlightedInvoiceId(null), 2000)
    return () => clearTimeout(timer)
  }, [highlightedInvoiceId])

  /** "View invoice" (the create toast): the row is shown, scrolled to and ringed for 2 s. */
  function viewInvoice(invoiceId: string) {
    setInvoicePeriod(PAYROLL_PERIOD_ALL)
    setHighlightedInvoiceId(invoiceId)
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-invoice-id="${invoiceId.replace(/["\\]/g, "")}"]`)
        ?.scrollIntoView?.({ block: "center", behavior: "smooth" })
    })
  }

  /**
   * The lines a PDF request carries: the server prints a stored invoice from its own frozen lines (the payload only has
   * to name one), so since V99 every invoice has a PDF; an older API build only knows the lines of this session's.
   */
  function pdfItems(invoice: InvoiceResponse) {
    const source = pdfSources[invoice.id]
    const items = source ? source.items : (invoice.items ?? [])
    return items.map(({ description, quantity, unitPrice, amount, discountPercent, groupLabel }) => ({
      description,
      quantity,
      unitPrice,
      amount,
      discountPercent: discountPercent ?? null,
      groupLabel: groupLabel ?? null,
    }))
  }

  async function downloadInvoicePdf(invoice: InvoiceResponse) {
    const source = pdfSources[invoice.id]
    const items = pdfItems(invoice)
    if (items.length === 0) return
    setDownloadingPdfId(invoice.id)
    try {
      const blob = await generateInvoicePdf({
        workspaceId,
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate ?? undefined,
        subtotal: source?.subtotal ?? invoice.subtotalAmount,
        totalDue: invoice.totalDue,
        currency: source?.billing.currency ?? invoice.currency ?? undefined,
        ...(source
          ? {
              billing: {
                beneficiaryName: source.billing.beneficiaryName,
                bankName: source.billing.bankName,
                accountNumber: source.billing.accountNumber,
                swiftCode: source.billing.swiftCode ?? undefined,
                address: source.billing.address ?? undefined,
                currency: source.billing.currency,
              },
            }
          : {}),
        items,
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `Invoice-${invoice.invoiceNumber}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't create the PDF",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setDownloadingPdfId(null)
    }
  }

  useEffect(() => {
    if (recentTasks.length === 0) return
    let cancelled = false
    Promise.all(
      recentTasks.map((t) =>
        getTask(t.id)
          .then((res) => [t.id, res.data] as const)
          .catch(() => null)
      )
    ).then((results) => {
      if (cancelled) return
      setTaskDetails((prev) => {
        const next = { ...prev }
        for (const r of results) if (r) next[r[0]] = r[1]
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [recentTasks])

  function startEditName() {
    if (!client) return
    setNameDraft(client.name)
    setEditingName(true)
  }

  async function saveName() {
    if (!client) return
    const trimmed = nameDraft.trim()
    if (!trimmed || trimmed === client.name) {
      setEditingName(false)
      return
    }
    setSavingName(true)
    try {
      const { data } = await renameClient(workspaceId, client.id, { name: trimmed })
      setEditingName(false)
      onUpdated?.(data)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't rename brand",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSavingName(false)
    }
  }

  return (
    <Sheet open={client !== null} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className="flex h-full w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-2xl"
      >
        {client && (
          <>
            <SheetTitle className="sr-only">{client.name}</SheetTitle>

            <div className="sticky top-0 z-10 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Client details
                </span>
                <SheetClose
                  aria-label="Close"
                  className="rounded-md p-1.5 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <X className="size-4" />
                </SheetClose>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3">
                {/* `min-w-48` gives the button group room to wrap below on a narrow sheet instead of squeezing this column. */}
                <div className="flex min-w-48 flex-1 items-center gap-3">
                  <span
                    className={cn(
                      "flex size-11 shrink-0 items-center justify-center rounded-full text-base font-semibold",
                      avatarStyle(client.id)
                    )}
                  >
                    {client.name.slice(0, 1).toUpperCase()}
                  </span>
                  {/*
                    `flex-1` (not just `min-w-0`) is load-bearing: without an
                    explicit grow, this div sizes by shrink-to-fit (its own
                    content width), and a shrink-to-fit box combined with
                    `truncate`'s `text-overflow: ellipsis` is a known browser
                    quirk — the intrinsic-width pass under-measures the text
                    by a few px, so even short text that fully fits gets
                    ellipsized against itself (confirmed empirically: "dawn"
                    rendered as "d…" here despite 300+px of free space).
                    `flex-1` forces a real, definite width so truncation only
                    fires when the text genuinely doesn't fit.
                  */}
                  <div className="min-w-0 flex-1">
                    {editingName ? (
                      <>
                        <span
                          ref={nameMeasureRef}
                          aria-hidden
                          className="pointer-events-none fixed -z-50 text-2xl font-bold whitespace-pre opacity-0"
                          style={{ top: -9999, left: -9999 }}
                        >
                          {nameDraft || " "}
                        </span>
                        <input
                          autoFocus
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              e.currentTarget.blur()
                            }
                            if (e.key === "Escape") {
                              e.preventDefault()
                              setEditingName(false)
                            }
                          }}
                          onBlur={saveName}
                          disabled={savingName}
                          style={{ width: nameInputWidth ? `${nameInputWidth + 20}px` : undefined }}
                          className="-mx-2 -my-0.5 min-w-[3ch] max-w-full rounded-md border border-border bg-background px-2 py-0.5 text-2xl font-bold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startEditName}
                        aria-label="Edit brand name"
                        className="-mx-2 -my-0.5 block w-full truncate rounded-md border border-transparent px-2 py-0.5 text-left text-2xl font-bold text-foreground outline-none transition-colors hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        {client.name}
                      </button>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <TierBadge tier={client.tier} />
                      {client.subsidiaries && client.subsidiaries.length > 0 && (
                        <Badge variant="secondary" className="px-2 py-0.5">
                          {client.subsidiaries.length} sub-{client.subsidiaries.length === 1 ? "brand" : "brands"}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-32 gap-1.5 text-primary-ink"
                    onClick={() => setShareDialogOpen(true)}
                  >
                    <Link2 className="size-3.5" />
                    Share link
                  </Button>
                  {canViewFinance && <Button size="sm" className="w-32 gap-1.5" onClick={() => setInvoiceDialogOpen(true)}>
                    <Receipt className="size-3.5" />
                    Create invoice
                  </Button>}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-4 px-5 py-4">
              {error && <p className="text-sm text-destructive">{error}</p>}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <StatTile
                  label="Total tasks"
                  value={loading ? "—" : clientTasks.length}
                  sub={loading ? undefined : `${activeTasks} active`}
                />
                <StatTile label="Completed" value={loading ? "—" : completedTasks} />
                <StatTile
                  label="Deposit balance"
                  value={client.depositBalance == null ? "—" : formatUsd(client.depositBalance)}
                />
              </div>

              <Panel title="Ratings">
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Input quality</span>
                    <Rating rating={client.inputQuality} showValue />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Payment rating</span>
                    <Rating rating={client.paymentRating} showValue />
                  </div>
                </div>
              </Panel>

              {/*
                Status automation v2 (W5-C) — who at the client hears about their tasks. Admins only; it hides itself
                otherwise. The per-client keys here and on ClientPaymentsPanel must differ: siblings sharing a key make
                React mount a new copy on every re-render and leave the old ones in the DOM.
              */}
              <ClientContactsSection
                key={`contacts-${client.id}`}
                workspaceId={workspaceId}
                clientId={client.id}
                brandName={client.name}
                projects={
                  client.parentId == null
                    ? (client.subsidiaries ?? []).map((p) => ({ id: p.id, name: p.name }))
                    : [{ id: client.id, name: client.name }]
                }
                defaultProjectId={client.parentId == null ? null : client.id}
              />

              {canViewFinance && <Panel
                title="Billing history"
                action={
                  showInvoicePeriodFilter && (
                    <PeriodSelect
                      workspaceId={workspaceId}
                      value={invoicePeriod}
                      onValueChange={setInvoicePeriod}
                      allPeriodsOption
                      noPeriodOption="Without a period"
                      ariaLabel="Show invoices of payroll period"
                      size="sm"
                      className="w-auto"
                      triggerClassName="h-7 min-w-0 max-w-48 text-xs"
                    />
                  )
                }
              >
                {invoicesError && !sortedInvoices ? (
                  <p className="py-4 text-center text-sm text-destructive">{invoicesError}</p>
                ) : !sortedInvoices ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
                ) : sortedInvoices.length === 0 ? (
                  <Empty className="py-4">
                    <EmptyHeader>
                      <EmptyMedia>
                        <EmptyInvoicesIllustration className="h-28 w-auto" />
                      </EmptyMedia>
                      <EmptyTitle>No invoices yet</EmptyTitle>
                      <EmptyDescription>
                        Invoices you create for {client.name} will show up here.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : shownInvoices && shownInvoices.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    No invoices for {client.name} {invoicePeriodLabel}.
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-border">
                    {(shownInvoices ?? []).map((invoice) => {
                      const voided = /void/i.test(invoice.status)
                      const confirming = confirmVoidId === invoice.id
                      const voiding = voidingId === invoice.id
                      const highlighted = highlightedInvoiceId === invoice.id
                      return (
                        <div
                          key={invoice.id}
                          data-invoice-id={invoice.id}
                          aria-current={highlighted ? "true" : undefined}
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-lg py-2 text-sm transition-shadow motion-reduce:transition-none",
                            highlighted && "ring-2 ring-ring/50"
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <Receipt className="size-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 font-medium text-foreground">
                                <span className="truncate">Invoice {invoice.invoiceNumber}</span>
                                <Badge
                                  variant={voided ? "destructive" : "outline"}
                                  size="sm"
                                  className="shrink-0"
                                >
                                  {formatInvoiceStatus(invoice.status)}
                                </Badge>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Issued {formatDateLabel(invoice.issueDate)}
                                {invoice.dueDate ? ` · Due ${formatDateLabel(invoice.dueDate)}` : ""}
                                {/* Round C: the payroll period the invoice bills (its current name). */}
                                {invoice.payrollPeriodName ? ` · ${invoice.payrollPeriodName}` : ""}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "font-semibold text-foreground tabular-nums",
                                voided && "text-muted-foreground line-through"
                              )}
                            >
                              {formatInvoiceTotal(invoice.totalDue, invoice.currency)}
                            </span>
                            {(pdfSources[invoice.id] || (invoice.items?.length ?? 0) > 0) && !confirming && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="gap-1"
                                disabled={downloadingPdfId === invoice.id}
                                onClick={() => void downloadInvoicePdf(invoice)}
                              >
                                {downloadingPdfId === invoice.id ? (
                                  <Spinner className="size-3.5" />
                                ) : (
                                  <Download className="size-3.5" />
                                )}
                                PDF
                              </Button>
                            )}
                            {!voided &&
                              (confirming ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={voiding}
                                    onClick={() => setConfirmVoidId(null)}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={voiding}
                                    onClick={() => handleVoidInvoice(invoice)}
                                  >
                                    {voiding && <Spinner className="size-3.5" />}
                                    Void
                                  </Button>
                                </>
                              ) : (
                                <Button variant="ghost" size="sm" onClick={() => setConfirmVoidId(invoice.id)}>
                                  Void
                                </Button>
                              ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </Panel>}

              {canViewFinance && <ClientPaymentsPanel
                key={`payments-${client.id}`}
                workspaceId={workspaceId}
                client={client}
                invoices={invoices}
                reloadInvoices={reloadInvoices}
              />}

              <Panel title="Recent tasks & videos">
                {loading ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
                ) : recentTasks.length === 0 ? (
                  <Empty className="py-4">
                    <EmptyHeader>
                      <EmptyMedia>
                        <EmptyRecentTasksIllustration className="h-28 w-auto" />
                      </EmptyMedia>
                      <EmptyTitle>No tasks yet</EmptyTitle>
                      <EmptyDescription>Tasks assigned to this brand will show up here.</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="flex flex-col divide-y divide-border">
                    {recentTasks.map((task) => {
                      const status = isKnownTaskStatus(task.status) ? task.status : null
                      const fileLink = taskDetails[task.id]?.fileLink ?? null
                      const hasVideo = looksLikeVideoLink(fileLink)
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onOpenTask?.(task.id)}
                          disabled={!onOpenTask}
                          className="flex items-center gap-2.5 py-2 text-left transition-colors enabled:hover:bg-muted/40 disabled:cursor-default"
                        >
                          <span
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-md",
                              hasVideo ? "bg-violet-500/10 text-violet-700 dark:text-violet-400" : "bg-muted text-muted-foreground"
                            )}
                          >
                            {hasVideo ? (
                              <Film className="size-4" />
                            ) : fileLink ? (
                              <ExternalLink className="size-4" />
                            ) : (
                              <ListChecks className="size-4" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {hasDeadline(task) ? `Due ${formatDeadlineWith(task, "en-US", DATE_LABEL_FORMAT)}` : "No deadline"}
                            </p>
                          </div>
                          {status && (
                            <Badge className={cn("h-5 shrink-0 border-none px-2", TASK_STATUS_STYLES[status])}>
                              {TASK_STATUS_LABELS[status]}
                            </Badge>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </Panel>
            </div>

            {canViewFinance && <CreateInvoiceDialog
              open={invoiceDialogOpen}
              onOpenChange={setInvoiceDialogOpen}
              client={client}
              workspaceId={workspaceId}
              onCreated={(invoice, pdfSource) => {
                if (pdfSource) setPdfSources((prev) => ({ ...prev, [invoice.id]: pdfSource }))
                // QA S5 (BUG-S5-028): by id. The editor now sends one create per click, and the server answers a reused
                // idempotency key with the invoice it already made — so the same row can still arrive twice (a retry, a
                // second editor). Billing history keys its rows by id, so a duplicate was a React key collision too.
                setInvoices((prev) =>
                  prev ? [invoice, ...prev.filter((row) => row.id !== invoice.id)] : [invoice],
                )
                // The editor shows the "Invoice … created" toast itself, with View invoice.
              }}
              onViewInvoice={viewInvoice}
              previousInvoices={invoices}
              agencyName={agencyName}
            />}
            <ShareClientLinkDialog
              open={shareDialogOpen}
              onOpenChange={setShareDialogOpen}
              client={client}
              workspaceId={workspaceId}
              onUpdated={onUpdated}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
