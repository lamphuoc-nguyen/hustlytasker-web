"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Receipt } from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import {
  ApiError,
  BILLING_FEATURE_NOT_IN_PLAN,
  FINANCE_TASK_NOT_BILLABLE,
  FINANCE_TASK_PERIOD_MISMATCH,
  PAYROLL_PERIOD_ALL,
  PAYROLL_PERIOD_NONE,
  createBillingProfile,
  createInvoice,
  getBillingProfiles,
  getUnbilledTasks,
  previewInvoice,
} from "@/lib/api"
import type {
  BillingProfileResponse,
  ClientResponse,
  InvoicePreviewItem,
  InvoicePreviewResponse,
  InvoiceResponse,
  PayrollPeriodFilter,
  UnbilledTaskResponse,
} from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import BillingProfilesManager from "@/components/dashboard/billing-profiles-manager"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { DateField } from "@/components/ui/date-field"

const invoiceInputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

/**
 * The selection no longer matches the server's unbilled tasks: the list is read again (QA VQ-06). Round C: 1608 = a
 * selected task moved to another payroll period than the one this invoice bills.
 */
const STALE_LIST_CODES: ReadonlySet<number> = new Set([
  1204,
  1205,
  FINANCE_TASK_NOT_BILLABLE,
  FINANCE_TASK_PERIOD_MISMATCH,
])

// Backend messages are Vietnamese. These are the codes the invoice and bank-details routes answer with that the shared
// map (lib/api-error-messages.ts) doesn't word for this dialog.
const INVOICE_ERROR_MESSAGES: Record<number, string> = {
  1204: "Some of these tasks were already invoiced, so they were taken off the list. Check the total and try again.",
  1205: "Some of these tasks were just invoiced elsewhere, so they were taken off the list. Check the total and try again.",
  1207: "This client isn't active in this workspace anymore.",
  1209: "Those bank details were deleted. Pick other bank details.",
  1212: "Some of these tasks don't belong to this client or its sub-clients.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Billing to make changes.",
  1275: "You've reached your plan's invoice limit for this month.",
  [FINANCE_TASK_NOT_BILLABLE]:
    "A task was cancelled or archived since this list loaded, so it was taken off. Check the total and try again.",
  [FINANCE_TASK_PERIOD_MISMATCH]:
    "Some of these tasks moved to another payroll period, so they were taken off the list. Check the total and try again.",
}

/**
 * Payroll period round C — the period an invoice's unbilled list is read for: what was picked, else the workspace's
 * newest OPEN period (`defaultPeriodId`, plan §2.5), else every period (no period open, or none at all). Null while the
 * period list is still being read (the unbilled list waits for it).
 */
export function invoicePeriodFilter(
  picked: PayrollPeriodFilter | null,
  periods: { loaded: boolean; error: string | null; defaultPeriodId: string | null },
): PayrollPeriodFilter | null {
  if (picked) return picked
  if (periods.loaded) return periods.defaultPeriodId ?? PAYROLL_PERIOD_ALL
  return periods.error ? PAYROLL_PERIOD_ALL : null
}

/** The body's `payrollPeriodId`: a period id only — "All periods" / "Without a period" send nothing (contract §9.2). */
function periodBodyField(filter: PayrollPeriodFilter | null): string | undefined {
  return filter && filter !== PAYROLL_PERIOD_ALL && filter !== PAYROLL_PERIOD_NONE ? filter : undefined
}

/** The unbilled list's `periodId`: "all" is the same as sending nothing. */
function periodQueryParam(filter: PayrollPeriodFilter): PayrollPeriodFilter | undefined {
  return filter === PAYROLL_PERIOD_ALL ? undefined : filter
}

/** English only: the codes above, then the shared map, then `fallback` — never the backend's `err.message`. */
export function invoiceErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status === 429) return "Too many changes in a short time. Try again in a minute."
  const code = apiErrorCode(err)
  return (code !== undefined && INVOICE_ERROR_MESSAGES[code]) || apiErrorMessage(err, fallback)
}

function describeFinanceError(err: unknown, fallback: string) {
  return {
    message: invoiceErrorMessage(err, fallback),
    notInPlan: err instanceof ApiError && err.code === BILLING_FEATURE_NOT_IN_PLAN,
  }
}

/**
 * What an invoice's PDF needs beyond the invoice itself. The saved invoice doesn't return its line items, so this
 * only exists for invoices created in this session, from the preview they were created with.
 */
export interface InvoicePdfSource {
  items: InvoicePreviewItem[]
  subtotal: number
  billing: BillingProfileResponse
}

export function formatInvoiceStatus(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}

/**
 * Why less deposit is used than was entered, or null when all of it is (QA VQ-01): the server never takes more than
 * the client's balance or the invoice's subtotal. Reads the preview's own figures — nothing is worked out here.
 */
export function depositCapNote(preview: InvoicePreviewResponse): string | null {
  const { requestedDepositDeduction: requested, expectedDepositDeduction: used, subtotalAmount: subtotal } = preview
  if (!(requested > used)) return null
  if (subtotal <= 0) return "There's nothing to pay on this invoice, so no deposit is used."
  if (used >= subtotal) return `The deposit covers the whole invoice, so only ${formatUsd(used)} of it is used.`
  return `Only ${formatUsd(used)} is left in the deposit balance, so that's what will be used.`
}

const EMPTY_PROFILE_DRAFT = {
  profileName: "",
  beneficiaryName: "",
  bankName: "",
  accountNumber: "",
  swiftCode: "",
  address: "",
}

/** Adds the first set of bank details an invoice can be issued against (Profile ADMIN). */
function BillingProfileForm({
  workspaceId,
  onCreated,
}: {
  workspaceId: string
  onCreated: (profile: BillingProfileResponse) => void
}) {
  const [draft, setDraft] = useState(EMPTY_PROFILE_DRAFT)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canSave = Boolean(
    draft.profileName.trim() && draft.beneficiaryName.trim() && draft.bankName.trim() && draft.accountNumber.trim()
  )

  async function save() {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const { data } = await createBillingProfile(workspaceId, {
        profileName: draft.profileName.trim(),
        beneficiaryName: draft.beneficiaryName.trim(),
        bankName: draft.bankName.trim(),
        accountNumber: draft.accountNumber.trim(),
        swiftCode: draft.swiftCode.trim() || undefined,
        address: draft.address.trim() || undefined,
        isDefault: true,
      })
      onCreated(data)
    } catch (err) {
      setError(invoiceErrorMessage(err, "Couldn't save the bank details."))
    } finally {
      setSaving(false)
    }
  }

  function field(key: keyof typeof EMPTY_PROFILE_DRAFT, label: string, placeholder?: string) {
    return (
      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
        {label}
        <input
          value={draft[key]}
          placeholder={placeholder}
          onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
          className={invoiceInputClass}
        />
      </label>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <p className="text-sm text-foreground">
        Add the bank details invoices will show. You only need to do this once.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {field("profileName", "Name", "e.g. Main USD account")}
        {field("beneficiaryName", "Beneficiary")}
        {field("bankName", "Bank")}
        {field("accountNumber", "Account number")}
        {field("swiftCode", "SWIFT (optional)")}
        {field("address", "Address (optional)")}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button size="sm" className="self-end" disabled={!canSave || saving} onClick={save}>
        {saving && <Spinner className="size-3.5" />}
        Save bank details
      </Button>
    </div>
  )
}

/**
 * Issues a real invoice (`POST .../finance/invoices`) for the client's
 * unbilled tasks — the server claims the tasks, deducts the deposit and emails
 * the client if an address is given. Totals come from the preview endpoint, so
 * what's shown is exactly what will be committed.
 */
export function CreateInvoiceDialog({
  open,
  onOpenChange,
  client,
  workspaceId,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  client: ClientResponse
  workspaceId: string
  onCreated: (invoice: InvoiceResponse, pdfSource: InvoicePdfSource | null) => void
}) {
  const [tasks, setTasks] = useState<UnbilledTaskResponse[] | null>(null)
  const [managingProfiles, setManagingProfiles] = useState(false)
  const [profiles, setProfiles] = useState<BillingProfileResponse[] | null>(null)
  const [loadError, setLoadError] = useState<{ message: string; notInPlan: boolean } | null>(null)
  // Payroll period round C: the unbilled list is filtered by client AND period (plan §2.5).
  const periods = usePayrollPeriods(workspaceId, { enabled: open })
  const [pickedPeriod, setPickedPeriod] = useState<PayrollPeriodFilter | null>(null)
  const periodFilter = invoicePeriodFilter(pickedPeriod, periods)
  const payrollPeriodId = periodBodyField(periodFilter)
  // The list read for which period — a list of another period is never shown or billed as this one.
  const [tasksFor, setTasksFor] = useState<PayrollPeriodFilter | null>(null)
  const [tasksError, setTasksError] = useState<{ message: string; notInPlan: boolean } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [billingProfileId, setBillingProfileId] = useState("")
  const [deduction, setDeduction] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [clientEmail, setClientEmail] = useState("")
  const [preview, setPreview] = useState<InvoicePreviewResponse | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<{ message: string; notInPlan: boolean } | null>(null)
  // Why tasks just left the list: the server refused part of the selection as not billable any more (QA VQ-06).
  const [listNotice, setListNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false

    async function load() {
      try {
        const profilesRes = await getBillingProfiles(workspaceId)
        if (cancelled) return
        setProfiles(profilesRes.data)
        const preferred = profilesRes.data.find((p) => p.isDefault) ?? profilesRes.data[0]
        setBillingProfileId(preferred?.id ?? "")
      } catch (err) {
        if (!cancelled) setLoadError(describeFinanceError(err, "Couldn't load billable tasks."))
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [open, workspaceId, client.id])

  // The client's unbilled tasks of the chosen period — read again whenever the period changes.
  useEffect(() => {
    if (!open || periodFilter === null) return
    let cancelled = false

    async function load(filter: PayrollPeriodFilter) {
      try {
        const { data } = await getUnbilledTasks(workspaceId, client.id, periodQueryParam(filter))
        if (cancelled) return
        setTasks(data)
        setTasksFor(filter)
        setTasksError(null)
        setSelected(new Set(data.filter((t) => t.jobPriceUSD != null).map((t) => t.id)))
      } catch (err) {
        if (cancelled) return
        setTasks(null)
        setTasksFor(filter)
        setTasksError(describeFinanceError(err, "Couldn't load billable tasks."))
      }
    }

    void load(periodFilter)
    return () => {
      cancelled = true
    }
  }, [open, workspaceId, client.id, periodFilter])

  const selectedIds = useMemo(() => [...selected].sort(), [selected])
  const deductionAmount = Math.max(0, Number(deduction) || 0)
  const maxDeduction = Math.max(0, client.depositBalance ?? 0)

  /**
   * A task in the selection was cancelled or archived (1602), or invoiced elsewhere (1204/1205), since the list loaded:
   * say so, read the unbilled tasks again and keep only the picks still on it. The totals follow the new selection.
   */
  const handleStaleList = useCallback(
    (err: unknown): boolean => {
      const code = apiErrorCode(err)
      if (code === undefined || !STALE_LIST_CODES.has(code)) return false
      setListNotice(invoiceErrorMessage(err, "Some tasks can't be billed any more."))
      const filter = periodFilter ?? PAYROLL_PERIOD_ALL
      getUnbilledTasks(workspaceId, client.id, periodQueryParam(filter))
        .then(({ data }) => {
          setTasks(data)
          setTasksFor(filter)
          setSelected((prev) => new Set([...prev].filter((id) => data.some((task) => task.id === id))))
        })
        .catch(() => undefined)
      return true
    },
    [workspaceId, client.id, periodFilter]
  )

  // The list on screen belongs to the chosen period (a period switch clears the totals until it is read).
  const listReady = tasks !== null && tasksFor === periodFilter

  // Debounced so typing a deposit amount doesn't fire a request per keystroke.
  useEffect(() => {
    if (!open || !listReady || selectedIds.length === 0 || !billingProfileId) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const { data } = await previewInvoice(workspaceId, {
          clientId: client.id,
          taskIds: selectedIds,
          billingProfileId,
          requestedDepositDeduction: deductionAmount,
          payrollPeriodId,
        })
        if (cancelled) return
        setPreview(data)
        setPreviewError(null)
      } catch (err) {
        if (cancelled) return
        if (handleStaleList(err)) {
          setPreview(null)
          setPreviewError(null)
          return
        }
        setPreviewError(invoiceErrorMessage(err, "Couldn't calculate the total."))
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    open,
    listReady,
    workspaceId,
    client.id,
    selectedIds,
    billingProfileId,
    deductionAmount,
    payrollPeriodId,
    handleStaleList,
  ])

  function changePeriod(next: string) {
    if (next === periodFilter) return
    setPickedPeriod(next)
    setSelected(new Set())
    setPreview(null)
    setPreviewError(null)
    setCreateError(null)
    setListNotice(null)
  }

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      setTasks(null)
      setTasksFor(null)
      setTasksError(null)
      setPickedPeriod(null)
      setProfiles(null)
      setLoadError(null)
      setSelected(new Set())
      setBillingProfileId("")
      setDeduction("")
      setDueDate("")
      setClientEmail("")
      setPreview(null)
      setPreviewError(null)
      setCreateError(null)
      setListNotice(null)
      setManagingProfiles(false)
    }
    onOpenChange(next)
  }

  async function handleCreate() {
    if (!listReady || selectedIds.length === 0 || !billingProfileId) return
    setCreating(true)
    setCreateError(null)
    setListNotice(null)
    try {
      const { data } = await createInvoice(workspaceId, {
        clientId: client.id,
        taskIds: selectedIds,
        billingProfileId,
        requestedDepositDeduction: deductionAmount,
        dueDate: dueDate ? `${dueDate}T00:00:00` : undefined,
        clientEmail: clientEmail.trim() || undefined,
        payrollPeriodId,
      })
      // Keep what the PDF needs, but only if the preview on screen matches what was just invoiced.
      const profile = profiles?.find((p) => p.id === billingProfileId)
      const previewMatches =
        preview !== null &&
        preview.items
          .map((item) => item.taskId)
          .sort()
          .join() === selectedIds.join()
      onCreated(
        data,
        previewMatches && profile ? { items: preview.items, subtotal: preview.subtotalAmount, billing: profile } : null
      )
      handleOpenChange(false)
    } catch (err) {
      if (!handleStaleList(err)) setCreateError(describeFinanceError(err, "Couldn't create the invoice."))
    } finally {
      setCreating(false)
    }
  }

  const notInPlan = Boolean(loadError?.notInPlan || tasksError?.notInPlan || createError?.notInPlan)
  const canCreate =
    !creating &&
    listReady &&
    Boolean(tasks && tasks.length > 0) &&
    selectedIds.length > 0 &&
    Boolean(billingProfileId) &&
    deductionAmount <= maxDeduction
  // Over the balance already shows its own error under the deposit field.
  const depositNote = preview && deductionAmount <= maxDeduction ? depositCapNote(preview) : null
  // The picker shows once the workspace has a period (they are created by hand: none = every task, as before).
  const showPeriodPicker = periods.loaded ? periods.periods.length > 0 : periods.error !== null
  const nothingLeft =
    !showPeriodPicker || periodFilter === PAYROLL_PERIOD_ALL
      ? `Nothing left to invoice for ${client.name}.`
      : periodFilter === PAYROLL_PERIOD_NONE
        ? `Nothing left to invoice for ${client.name} without a period.`
        : `Nothing left to invoice for ${client.name} in ${periods.findPeriod(periodFilter)?.name ?? "this period"}.`

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Opened from inside the client sheet — see `forceBackdrop` for why outside clicks need it. */}
      <DialogContent forceBackdrop className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create invoice</DialogTitle>
          <DialogDescription>
            Bill {client.name} and its sub-clients for tasks that haven&apos;t been invoiced yet.
          </DialogDescription>
        </DialogHeader>

        {listNotice && !notInPlan && !loadError && (
          <p role="status" className="text-sm text-destructive">
            {listNotice}
          </p>
        )}

        {notInPlan ? (
          <p className="py-4 text-sm text-muted-foreground">
            Invoicing isn&apos;t included in your current plan.{" "}
            <Link
              href="/dashboard/settings/billing"
              className="font-medium text-foreground underline underline-offset-2"
            >
              See plans
            </Link>
          </p>
        ) : loadError ? (
          <p className="py-4 text-sm text-destructive">{loadError.message}</p>
        ) : (
          <>
            {showPeriodPicker && (
              <div className="flex flex-col gap-1">
                <label htmlFor="invoice-payroll-period" className="text-xs font-medium text-muted-foreground">
                  Payroll period
                </label>
                <PeriodSelect
                  id="invoice-payroll-period"
                  workspaceId={workspaceId}
                  value={periodFilter}
                  onValueChange={changePeriod}
                  allPeriodsOption
                  noPeriodOption="Without a period"
                  disabled={creating}
                  triggerClassName="h-9 w-full rounded-lg"
                  className="w-full"
                />
              </div>
            )}
            {tasksError ? (
              <p className="py-4 text-sm text-destructive">{tasksError.message}</p>
            ) : !listReady || !profiles ? (
              <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Spinner className="size-4" />
                Loading billable tasks...
              </div>
            ) : !tasks || tasks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {nothingLeft}
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
                  {tasks.map((task) => (
                    <label
                      key={task.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60"
                    >
                      <Checkbox
                        checked={selected.has(task.id)}
                        onCheckedChange={(v) => toggle(task.id, !!v)}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm text-foreground">{task.title}</span>
                        {/* Across periods, say which one each task is paid (and billed) in. */}
                        {showPeriodPicker && periodFilter === PAYROLL_PERIOD_ALL && (
                          <span className="truncate text-xs text-muted-foreground">
                            {task.payrollPeriodName ?? "No period"}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-sm font-medium text-foreground">
                        {task.jobPriceUSD != null ? (
                          formatUsd(task.jobPriceUSD)
                        ) : (
                          <span className="text-muted-foreground">No price</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>

                <Separator />

                {profiles.length === 0 ? (
                  <BillingProfileForm
                    workspaceId={workspaceId}
                    onCreated={(profile) => {
                      setProfiles([profile])
                      setBillingProfileId(profile.id)
                    }}
                  />
                ) : managingProfiles ? (
                  <BillingProfilesManager
                    workspaceId={workspaceId}
                    profiles={profiles}
                    onChange={(next) => {
                      setProfiles(next)
                      if (!next.some((p) => p.id === billingProfileId)) {
                        setBillingProfileId((next.find((p) => p.isDefault) ?? next[0])?.id ?? "")
                      }
                      if (next.length === 0) setManagingProfiles(false)
                    }}
                    onDone={() => setManagingProfiles(false)}
                  />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-1 sm:col-span-2">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                        <label htmlFor="invoice-bank-details">Bank details</label>
                        <button
                          type="button"
                          onClick={() => setManagingProfiles(true)}
                          className="font-medium text-foreground underline-offset-2 hover:underline"
                        >
                          Manage
                        </button>
                      </div>
                      <select
                        id="invoice-bank-details"
                        value={billingProfileId}
                        onChange={(e) => setBillingProfileId(e.target.value)}
                        className={invoiceInputClass}
                      >
                        {profiles.map((profile) => (
                          <option key={profile.id} value={profile.id}>
                            {profile.profileName} — {profile.bankName} {profile.accountNumber}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                      Use deposit (balance {formatUsd(maxDeduction)})
                      <input
                        type="number"
                        min={0}
                        max={maxDeduction}
                        step="0.01"
                        value={deduction}
                        placeholder="0"
                        onChange={(e) => setDeduction(e.target.value)}
                        className={invoiceInputClass}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                      Due date (optional)
                      <DateField value={dueDate} onChange={setDueDate} clearable />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
                      Email the invoice to (optional)
                      <input
                        type="email"
                        value={clientEmail}
                        placeholder="client@example.com"
                        onChange={(e) => setClientEmail(e.target.value)}
                        className={invoiceInputClass}
                      />
                    </label>
                    {deductionAmount > maxDeduction && (
                      <p className="text-xs text-destructive sm:col-span-2">
                        That&apos;s more than the client&apos;s deposit balance.
                      </p>
                    )}
                  </div>
                )}

                {selectedIds.length > 0 && billingProfileId && (preview || previewError) && (
                  <>
                    <Separator />
                    {previewError ? (
                      <p className="text-sm text-destructive">{previewError}</p>
                    ) : (
                      preview && (
                        <div className="flex flex-col gap-1 text-sm">
                          <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>
                            <span className="tabular-nums">{formatUsd(preview.subtotalAmount)}</span>
                          </div>
                          {/* QA VQ-01: the deposit the server will actually use, not the amount typed in — and the
                              total is the server's, already net of it. Nothing here subtracts the deposit again. */}
                          {preview.expectedDepositDeduction > 0 && (
                            <div className="flex justify-between text-muted-foreground">
                              <span>Deposit used</span>
                              <span className="tabular-nums">−{formatUsd(preview.expectedDepositDeduction)}</span>
                            </div>
                          )}
                          {depositNote && <p className="text-xs text-muted-foreground">{depositNote}</p>}
                          {/* The period the server will stamp on the invoice (it never changes afterwards). */}
                          {showPeriodPicker && (
                            <div className="flex justify-between gap-3 text-muted-foreground">
                              <span>This invoice bills</span>
                              <span className="truncate text-right text-foreground">
                                {preview.payrollPeriodName ?? "No single payroll period"}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-muted-foreground">Total due</span>
                            <span className="text-lg font-bold text-foreground tabular-nums">
                              {formatUsd(preview.totalDue)}
                            </span>
                          </div>
                        </div>
                      )
                    )}
                  </>
                )}

                {createError && !createError.notInPlan && (
                  <p className="text-sm text-destructive">{createError.message}</p>
                )}
              </div>
            )}
          </>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => handleOpenChange(false)} disabled={creating}>
            Cancel
          </Button>
          <Button className="gap-1.5" disabled={!canCreate} onClick={handleCreate}>
            {creating ? <Spinner className="size-4" /> : <Receipt className="size-4" />}
            Create invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
