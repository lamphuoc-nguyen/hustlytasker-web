"use client"

import { useEffect, useState } from "react"
import { Plus, Trash2, Wallet } from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import { formatDateLabel } from "@/lib/format-invitation"
import { ApiError, deletePayment, getClientPayments, recordPayment } from "@/lib/api"
import type { ClientResponse, InvoiceResponse, PaymentResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const inputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

const METHODS = ["Bank transfer", "PayPal", "Wise", "Card", "Cash", "Other"]

// Backend messages are Vietnamese; map the codes these endpoints return.
const PAYMENT_ERROR_MESSAGES: Record<number, string> = {
  1206: "Enter an amount above zero.",
  1207: "This client isn't active in this workspace anymore.",
  1210: "That payment was already deleted.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Billing to make changes.",
}

function paymentErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "Too many changes in a short time. Try again in a minute."
  return (err.code !== undefined && PAYMENT_ERROR_MESSAGES[err.code]) || err.message || fallback
}

/** Money received from a client: record it (optionally against one of their invoices), see it, delete it. */
export default function ClientPaymentsPanel({
  workspaceId,
  client,
  invoices,
  onInvoicePaid,
}: {
  workspaceId: string
  client: ClientResponse
  invoices: InvoiceResponse[] | null
  /** A payment was recorded against this invoice, which the backend has marked PAID. */
  onInvoicePaid: (invoiceId: string) => void
}) {
  const [payments, setPayments] = useState<PaymentResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [amount, setAmount] = useState("")
  const [invoiceId, setInvoiceId] = useState("")
  const [method, setMethod] = useState("")
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getClientPayments(workspaceId, client.id)
      .then(({ data }) => {
        if (!cancelled) setPayments(data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(paymentErrorMessage(err, "Couldn't load payments."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, client.id])

  const sorted = payments ? [...payments].sort((a, b) => b.paidAt.localeCompare(a.paidAt)) : null
  const total = payments?.reduce((sum, p) => sum + p.amount, 0) ?? 0
  const invoiceNumberById = new Map((invoices ?? []).map((i) => [i.id, i.invoiceNumber]))
  const openInvoices = (invoices ?? []).filter((i) => !/void|paid/i.test(i.status))

  function resetForm() {
    setFormOpen(false)
    setAmount("")
    setInvoiceId("")
    setMethod("")
    setNote("")
    setFormError(null)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const value = Math.round(Number(amount) * 100) / 100
    if (!(value > 0)) {
      setFormError("Enter an amount above zero.")
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const { data } = await recordPayment(workspaceId, {
        clientId: client.id,
        amount: value,
        invoiceId: invoiceId || undefined,
        method: method || undefined,
        note: note.trim() || undefined,
      })
      setPayments((prev) => [data, ...(prev ?? [])])
      if (invoiceId) onInvoicePaid(invoiceId)
      toast.add({
        type: "success",
        title: `Recorded ${formatUsd(data.amount)} from ${client.name}`,
        description: invoiceId ? `Invoice ${invoiceNumberById.get(invoiceId) ?? ""} is now marked paid.` : undefined,
      })
      resetForm()
    } catch (err) {
      setFormError(paymentErrorMessage(err, "Couldn't record the payment."))
    } finally {
      setSaving(false)
    }
  }

  async function remove(payment: PaymentResponse) {
    setDeletingId(payment.id)
    try {
      await deletePayment(workspaceId, payment.id)
      setPayments((prev) => prev?.filter((p) => p.id !== payment.id) ?? prev)
      toast.add({
        type: "success",
        title: "Payment deleted",
        description: payment.invoiceId ? "Its invoice stays marked as paid — change that separately if needed." : undefined,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the payment",
        description: paymentErrorMessage(err, "Please try again."),
      })
    } finally {
      setDeletingId(null)
      setConfirmDeleteId(null)
    }
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-primary-ink uppercase">Payments</h3>
        {!formOpen && (
          <Button variant="ghost" size="sm" className="gap-1" onClick={() => setFormOpen(true)}>
            <Plus className="size-3.5" />
            Record payment
          </Button>
        )}
      </div>

      {formOpen && (
        <form onSubmit={save} className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Amount (USD)
              <input
                autoFocus
                type="number"
                min={0.01}
                step="0.01"
                value={amount}
                placeholder="0.00"
                onChange={(e) => setAmount(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              For invoice (optional)
              <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} disabled={saving} className={inputClass}>
                <option value="">No specific invoice</option>
                {openInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    Invoice {invoice.invoiceNumber} · {formatUsd(invoice.totalDue)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Method (optional)
              <select value={method} onChange={(e) => setMethod(e.target.value)} disabled={saving} className={inputClass}>
                <option value="">Not specified</option>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
              Note (optional)
              <input
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>
          </div>
          {invoiceId && (
            <p className="text-xs text-muted-foreground">Recording this marks the invoice as paid.</p>
          )}
          {formError && <p className="text-sm text-destructive">{formError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={resetForm}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving || !amount}>
              {saving && <Spinner className="size-3.5" />}
              Record
            </Button>
          </div>
        </form>
      )}

      {loadError && !sorted ? (
        <p className="py-4 text-center text-sm text-destructive">{loadError}</p>
      ) : !sorted ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Loading payments...</p>
      ) : sorted.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">No payments recorded for {client.name} yet.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">Received {formatUsd(total)} in total.</p>
          <div className="flex flex-col divide-y divide-border">
            {sorted.map((payment) => {
              const invoiceNumber = payment.invoiceId ? invoiceNumberById.get(payment.invoiceId) : null
              const details = [
                formatDateLabel(payment.paidAt),
                payment.method,
                invoiceNumber ? `Invoice ${invoiceNumber}` : null,
                payment.note,
              ].filter(Boolean)
              const confirming = confirmDeleteId === payment.id
              const deleting = deletingId === payment.id
              return (
                <div key={payment.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <Wallet className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground tabular-nums">{formatUsd(payment.amount)}</p>
                      <p className="truncate text-xs text-muted-foreground">{details.join(" · ")}</p>
                    </div>
                  </div>
                  {confirming ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="ghost" size="sm" disabled={deleting} onClick={() => setConfirmDeleteId(null)}>
                        Cancel
                      </Button>
                      <Button variant="destructive" size="sm" disabled={deleting} onClick={() => void remove(payment)}>
                        {deleting && <Spinner className="size-3.5" />}
                        Delete
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete payment"
                      className="shrink-0 hover:text-destructive"
                      onClick={() => setConfirmDeleteId(payment.id)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
