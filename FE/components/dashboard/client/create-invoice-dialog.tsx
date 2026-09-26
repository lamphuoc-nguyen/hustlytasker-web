"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Receipt } from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import {
  ApiError,
  BILLING_FEATURE_NOT_IN_PLAN,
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
  UnbilledTaskResponse,
} from "@/lib/api"
import BillingProfilesManager from "@/components/dashboard/billing-profiles-manager"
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

function describeFinanceError(err: unknown, fallback: string) {
  return {
    message: err instanceof ApiError ? err.message : fallback,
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
      setError(err instanceof ApiError ? err.message : "Couldn't save the bank details.")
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
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [billingProfileId, setBillingProfileId] = useState("")
  const [deduction, setDeduction] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [clientEmail, setClientEmail] = useState("")
  const [preview, setPreview] = useState<InvoicePreviewResponse | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<{ message: string; notInPlan: boolean } | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false

    async function load() {
      try {
        const [tasksRes, profilesRes] = await Promise.all([
          getUnbilledTasks(workspaceId, client.id),
          getBillingProfiles(workspaceId),
        ])
        if (cancelled) return
        setTasks(tasksRes.data)
        setProfiles(profilesRes.data)
        setSelected(new Set(tasksRes.data.filter((t) => t.jobPriceUSD != null).map((t) => t.id)))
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

  const selectedIds = useMemo(() => [...selected].sort(), [selected])
  const deductionAmount = Math.max(0, Number(deduction) || 0)
  const maxDeduction = Math.max(0, client.depositBalance)

  // Debounced so typing a deposit amount doesn't fire a request per keystroke.
  useEffect(() => {
    if (!open || selectedIds.length === 0 || !billingProfileId) return
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const { data } = await previewInvoice(workspaceId, {
          clientId: client.id,
          taskIds: selectedIds,
          billingProfileId,
          requestedDepositDeduction: deductionAmount,
        })
        if (cancelled) return
        setPreview(data)
        setPreviewError(null)
      } catch (err) {
        if (!cancelled) setPreviewError(err instanceof ApiError ? err.message : "Couldn't calculate the total.")
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, workspaceId, client.id, selectedIds, billingProfileId, deductionAmount])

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
      setManagingProfiles(false)
    }
    onOpenChange(next)
  }

  async function handleCreate() {
    if (selectedIds.length === 0 || !billingProfileId) return
    setCreating(true)
    setCreateError(null)
    try {
      const { data } = await createInvoice(workspaceId, {
        clientId: client.id,
        taskIds: selectedIds,
        billingProfileId,
        requestedDepositDeduction: deductionAmount,
        dueDate: dueDate ? `${dueDate}T00:00:00` : undefined,
        clientEmail: clientEmail.trim() || undefined,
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
      setCreateError(describeFinanceError(err, "Couldn't create the invoice."))
    } finally {
      setCreating(false)
    }
  }

  const notInPlan = Boolean(loadError?.notInPlan || createError?.notInPlan)
  const canCreate =
    !creating &&
    Boolean(tasks && tasks.length > 0) &&
    selectedIds.length > 0 &&
    Boolean(billingProfileId) &&
    deductionAmount <= maxDeduction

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
        ) : !tasks || !profiles ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            Loading billable tasks...
          </div>
        ) : tasks.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nothing left to invoice for {client.name}.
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
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">{task.title}</span>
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
                      {preview.requestedDepositDeduction > 0 && (
                        <div className="flex justify-between text-muted-foreground">
                          <span>Deposit used</span>
                          <span className="tabular-nums">−{formatUsd(preview.requestedDepositDeduction)}</span>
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
