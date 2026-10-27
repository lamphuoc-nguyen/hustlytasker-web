"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Plus, Trash2, Wallet } from "lucide-react"

import { currencyCodeOf } from "@/lib/currency"
import { formatInvoiceTotal } from "@/lib/format-money"
import { formatDateLabel } from "@/lib/format-invitation"
import {
  ApiError,
  FINANCE_INVOICE_VOID_NO_PAYMENT,
  FINANCE_PAYMENT_KEY_REUSED,
  deletePayment,
  getClientPayments,
  recordPayment,
} from "@/lib/api"
import type { ClientResponse, InvoiceResponse, PaymentResponse, RecordPaymentRequest } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { formatInvoiceStatus } from "@/components/dashboard/client/create-invoice-dialog"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const inputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

const METHODS = ["Bank transfer", "PayPal", "Wise", "Card", "Cash", "Other"]

// Backend messages are Vietnamese. These are the codes these endpoints return that the shared map
// (lib/api-error-messages.ts) doesn't list; 1362 lives here because the backend also uses it for a project's link limit.
const PAYMENT_ERROR_MESSAGES: Record<number, string> = {
  1206: "Enter an amount above zero.",
  1207: "This client isn't active in this folder anymore.",
  1210: "That payment was already deleted.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
  1362: "That invoice isn't one of this client's. Pick another one.",
}

/**
 * A new operation key for one Record payment submission (QA VQ-03). `crypto.randomUUID` exists only in a secure
 * context (https or localhost); on a plain-http address the same version 4 UUID is built from `getRandomValues`.
 */
export function newPaymentKey(): string {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID()
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** English only: the codes above, then the shared map (1593 and the rest), then `fallback` — never `err.message`. */
export function paymentErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.status === 429) return "Too many changes in a short time. Try again in a minute."
  const code = apiErrorCode(err)
  return (code !== undefined && PAYMENT_ERROR_MESSAGES[code]) || apiErrorMessage(err, fallback)
}

/**
 * The toast line after a payment recorded against an invoice, from the status the server now reports for it
 * (QA VQ-02): PAID only once the invoice's payments cover its total due, so a part payment leaves it Sent.
 */
export function recordedAgainstInvoiceNote(invoice: InvoiceResponse | undefined, invoiceNumber: string): string {
  if (invoice?.status === "PAID") return `Invoice ${invoiceNumber} is now marked paid.`
  if (invoice && invoice.status !== "VOID") {
    return `Invoice ${invoiceNumber} stays ${formatInvoiceStatus(invoice.status)} until its payments reach ${formatInvoiceTotal(invoice.totalDue, invoice.currency)}.`
  }
  return `Recorded against invoice ${invoiceNumber}.`
}

/**
 * The toast line after deleting a payment that was recorded against an invoice: the server works the invoice's status
 * out again from the payments left (QA VQ-02). Nothing to say when it didn't change from Sent or Void.
 */
export function deletedFromInvoiceNote(
  before: InvoiceResponse | undefined,
  after: InvoiceResponse | undefined,
  invoiceNumber: string
): string | undefined {
  if (!after) return `Invoice ${invoiceNumber} was updated to match the payments left.`
  if (after.status === "PAID") return `Invoice ${invoiceNumber} is still paid: the payments left cover its total due.`
  if (before?.status === "PAID") return `Invoice ${invoiceNumber} is no longer marked paid.`
  return undefined
}

/** Money received from a client: record it (optionally against one of their invoices), see it, delete it. */
export default function ClientPaymentsPanel({
  workspaceId,
  client,
  invoices,
  reloadInvoices,
}: {
  workspaceId: string
  client: ClientResponse
  invoices: InvoiceResponse[] | null
  /**
   * Reads the client's invoices again and returns them, or null if that failed. Called after a payment tied to an
   * invoice is recorded or deleted, since the server may have changed that invoice's status (QA VQ-02).
   */
  reloadInvoices: () => Promise<InvoiceResponse[] | null>
}) {
  const invoiceFieldId = useId()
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
  // QA VQ-03: the operation key of the payment being recorded, with the exact payload it was made for. Every attempt at
  // that payload sends the same key — Record again after a failure, a second click while the first is still in flight,
  // the client's own retry after a session refresh — so the server records it once. A payload the key wasn't made for
  // (the form was edited) gets a new key, and the key is dropped once the server recorded the payment or refused the key
  // (1600). Cancel keeps it: an attempt that never got an answer may have been recorded, and the same payment entered
  // again is then answered with it instead of being recorded twice.
  const submission = useRef<{ key: string; payload: string } | null>(null)
  // Keys the server already answered with a payment: another request of the same submission is only its echo.
  const answeredKeys = useRef(new Set<string>())
  const inFlight = useRef(0)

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
  const invoiceNumberById = new Map((invoices ?? []).map((i) => [i.id, i.invoiceNumber]))
  /** The currency a recorded payment is in: its invoice's, else the deposit's (see `payCurrency`). */
  const currencyOf = (payment: PaymentResponse) =>
    (payment.invoiceId ? invoices?.find((i) => i.id === payment.invoiceId)?.currency : null) || "USD"
  // QA S5 (BUG-S5-029): one line per currency. A single sum added a dong invoice's payment to a dollar one's and
  // printed the result as dollars.
  const totals = new Map<string, number>()
  for (const payment of payments ?? []) {
    const currency = currencyOf(payment)
    totals.set(currency, (totals.get(currency) ?? 0) + payment.amount)
  }
  const totalText = [...totals].map(([currency, sum]) => formatInvoiceTotal(sum, currency)).join(" · ")
  // An invoice the deposit fully covered ($0 due) has nothing to pay; a payment on it would only be an overpayment that
  // marks it paid and blocks voiding it (and refunding its deposit).
  const openInvoices = (invoices ?? []).filter((i) => !/void|paid/i.test(i.status) && i.totalDue > 0)
  /**
   * QA S5 (BUG-S5-029) — the unit this amount is recorded in. A payment carries no currency of its own: the server
   * stores the number and compares the invoice's payments straight against its `totalDue`, so a payment tied to an
   * invoice is in THAT invoice's currency and one tied to none is in the deposit's (dollars). The field said
   * "Amount (USD)" either way, so 10 against a 1.500.000 đ invoice was taken in, confirmed as "Recorded $10" and then
   * explained with "…until its payments reach 1.500.000 đ" — two units in one sentence, neither of them converted.
   */
  const payCurrency = (invoiceId ? invoices?.find((i) => i.id === invoiceId)?.currency : null) || "USD"
  const payCurrencyCode = currencyCodeOf(payCurrency) ?? "USD"
  const payInDong = payCurrencyCode === "VND"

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
    // QA S5 (BUG-S5-029): the dong has no minor unit — a dong payment is recorded whole, like every other dong figure.
    const value = payInDong ? Math.round(Number(amount)) : Math.round(Number(amount) * 100) / 100
    if (!(value > 0)) {
      setFormError("Enter an amount above zero.")
      return
    }
    const request: RecordPaymentRequest = {
      clientId: client.id,
      amount: value,
      invoiceId: invoiceId || undefined,
      method: method || undefined,
      note: note.trim() || undefined,
    }
    const payload = JSON.stringify(request)
    if (submission.current?.payload !== payload) submission.current = { key: newPaymentKey(), payload }
    const key = submission.current.key
    inFlight.current += 1
    setSaving(true)
    setFormError(null)
    try {
      const { data } = await recordPayment(workspaceId, request, key)
      // A repeated key is answered with the payment already recorded: it is listed once.
      setPayments((prev) => [data, ...(prev ?? []).filter((p) => p.id !== data.id)])
      if (answeredKeys.current.has(key)) return
      answeredKeys.current.add(key)
      // Recorded: the next payment is a new submission with a new key.
      if (submission.current?.key === key) submission.current = null
      let description: string | undefined
      if (invoiceId) {
        // The server decides PAID from the invoice's payments in total, so read its status back instead of assuming it.
        const fresh = await reloadInvoices().catch(() => null)
        description = recordedAgainstInvoiceNote(
          fresh?.find((i) => i.id === invoiceId),
          invoiceNumberById.get(invoiceId) ?? ""
        )
      }
      toast.add({
        type: "success",
        title: `Recorded ${formatInvoiceTotal(data.amount, payCurrency)} from ${client.name}`,
        description,
      })
      resetForm()
    } catch (err) {
      // Another request of this submission already recorded the payment: this one's failure changes nothing.
      if (answeredKeys.current.has(key)) return
      const code = apiErrorCode(err)
      // The server refused the key itself: nothing was recorded, and the next attempt needs a new one. The list is read
      // again so the admin can see what that key did record.
      if (code === FINANCE_PAYMENT_KEY_REUSED) {
        if (submission.current?.key === key) submission.current = null
        void getClientPayments(workspaceId, client.id)
          .then(({ data }) => setPayments(data))
          .catch(() => undefined)
      }
      setFormError(paymentErrorMessage(err, "Couldn't record the payment."))
      // The invoice was voided since this list loaded: drop it from the choices and unpick it.
      if (code === FINANCE_INVOICE_VOID_NO_PAYMENT) {
        setInvoiceId("")
        void reloadInvoices().catch(() => null)
      }
    } finally {
      inFlight.current -= 1
      if (inFlight.current === 0) setSaving(false)
    }
  }

  async function remove(payment: PaymentResponse) {
    setDeletingId(payment.id)
    try {
      await deletePayment(workspaceId, payment.id)
      setPayments((prev) => prev?.filter((p) => p.id !== payment.id) ?? prev)
      let description: string | undefined
      if (payment.invoiceId) {
        // The server works the invoice's status out again from the payments left — PAID can go back to Sent.
        const before = invoices?.find((i) => i.id === payment.invoiceId)
        const fresh = await reloadInvoices().catch(() => null)
        description = deletedFromInvoiceNote(
          before,
          fresh?.find((i) => i.id === payment.invoiceId),
          invoiceNumberById.get(payment.invoiceId) ?? ""
        )
      }
      toast.add({ type: "success", title: "Payment deleted", description })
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
              {`Amount (${payCurrencyCode})`}
              <input
                autoFocus
                type="number"
                min={payInDong ? 1 : 0.01}
                step={payInDong ? "1" : "0.01"}
                value={amount}
                placeholder="0.00"
                onChange={(e) => setAmount(e.target.value)}
                disabled={saving}
                className={inputClass}
              />
            </label>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <label htmlFor={invoiceFieldId} className="text-xs font-medium text-muted-foreground">
                  For invoice (optional)
                </label>
                <HelpTip
                  topic="For invoice"
                  content="The invoice is marked paid once its payments cover the total due."
                  descriptionId={`${invoiceFieldId}-help`}
                />
              </div>
              <select
                id={invoiceFieldId}
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                disabled={saving}
                aria-describedby={`${invoiceFieldId}-help`}
                className={inputClass}
              >
                <option value="">No specific invoice</option>
                {openInvoices.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    Invoice {invoice.invoiceNumber} · {formatInvoiceTotal(invoice.totalDue, invoice.currency)}
                  </option>
                ))}
              </select>
            </div>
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
        <p className="py-4 text-center text-sm text-muted-foreground">Loading…</p>
      ) : sorted.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">No payments recorded for {client.name} yet.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">Received {totalText} in total.</p>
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
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                      <Wallet className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground tabular-nums">
                        {formatInvoiceTotal(payment.amount, currencyOf(payment))}
                      </p>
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
