"use client"

import { Fragment, useState } from "react"
import { Download, Receipt } from "lucide-react"

import { downloadPortalFile, portalInvoicePdfUrl } from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type { PortalInvoice } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePortal } from "@/lib/hooks/use-portal"
import { humanizeInvoiceStatus, invoiceStatusStyle } from "@/lib/constants/portal"
import {
  formatPortalDate,
  formatPortalMoney,
  invoiceDepositApplied,
  isOutstandingInvoice,
} from "@/lib/portal-format"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/**
 * Invoices in the link's scope.
 *
 * These numbers are the invoice's own — the sell price that was frozen at
 * issue time — and nothing on this page derives a total from anything else.
 * There is deliberately no tax line: the business doesn't charge tax, the real
 * invoices go straight from Subtotal to Total Due, and rendering "Tax: 0.00"
 * would put something on a client's bill that isn't on their bill. A deposit is
 * on their bill, though: when the total due is below the subtotal, a "Less
 * deposit" line explains the gap, as the PDF and the original invoices do.
 *
 * Invoice editor (V99): an invoice the agency edited carries its sheet — title,
 * bill-to block, PO / reference, per-line discounts, group rows, an invoice
 * discount, tax, notes, terms and a payment link — and the card shows each of
 * them where the PDF prints it, only when it is set. Invoices issued before
 * carry none of them and render as they always did.
 */
export default function PortalBillingView() {
  const { invoices } = usePortal()

  const outstanding = invoices.filter(isOutstandingInvoice)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Billing</h1>
        <p className="text-sm text-muted-foreground">
          {invoices.length === 0
            ? "No invoices have been issued to you yet."
            : `${invoices.length} ${invoices.length === 1 ? "invoice" : "invoices"}${
                outstanding.length > 0 ? `, ${outstanding.length} outstanding` : ""
              }.`}
        </p>
      </header>

      {invoices.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Receipt className="size-5" />
          </span>
          <p className="text-sm font-medium text-foreground">Nothing to pay</p>
          <p className="text-sm text-muted-foreground">
            Invoices will show up here once they&apos;re issued.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {invoices.map((invoice) => (
            <InvoiceCard key={invoice.id} invoice={invoice} />
          ))}
        </div>
      )}
    </div>
  )
}

function InvoiceCard({ invoice }: { invoice: PortalInvoice }) {
  const { token } = usePortal()
  const [downloading, setDownloading] = useState(false)

  const issued = formatPortalDate(invoice.issueDate)
  const due = formatPortalDate(invoice.dueDate)
  // V99: the server's own "Less Deposit" figure (net of any discount and tax); older builds: the printed gap.
  const deposit = invoice.depositApplied ?? invoiceDepositApplied(invoice)
  // A voided invoice asks for nothing: like its PDF ("Voided — nothing is due", no PAYMENT INFORMATION), no discount or
  // tax rows and no payment details at all — neither the payment link nor the bank details (owner decision 2026-10-19).
  // The other rows a voided card showed before are kept.
  const voided = invoice.status === "VOID"
  const discount = voided ? 0 : (invoice.discountAmount ?? 0)
  const tax = voided ? 0 : (invoice.taxAmount ?? 0)
  const paymentLink = voided ? null : (invoice.paymentLink ?? null)
  const bank = voided ? null : invoice.billing
  const lineDiscounts = invoice.items.some((item) => (item.discountPercent ?? 0) > 0)
  const columns = lineDiscounts ? 5 : 4
  const billTo =
    invoice.billTo && (invoice.billTo.name || invoice.billTo.address || invoice.billTo.email) ? invoice.billTo : null
  // The issuer prints on every PDF, but its name alone is the agency the portal already belongs to: the block shows
  // once the sheet gave it an address or an email.
  const issuer = invoice.issuer && (invoice.issuer.address || invoice.issuer.email) ? invoice.issuer : null

  async function handleDownload() {
    setDownloading(true)
    try {
      await downloadPortalFile(
        token,
        portalInvoicePdfUrl(token, invoice.id),
        `${invoice.invoiceNumber}.pdf`,
      )
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't download that invoice",
        description: portalErrorMessage(err, "Please try again."),
      })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">{invoice.invoiceNumber}</h2>
            {invoice.title && <span className="text-sm text-muted-foreground">{invoice.title}</span>}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                invoiceStatusStyle(invoice.status)
              )}
            >
              {humanizeInvoiceStatus(invoice.status)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {/* Round C: the payroll period the invoice bills (owner decision: clients see period names). */}
            {[
              issued && `Issued ${issued}`,
              // Due on receipt prints "<LABEL>  On Receipt" on the PDF: an edited label shows here too (no label and no
              // date: nothing, as before).
              due
                ? `${invoice.dueDateLabel ? capitalizeLabel(invoice.dueDateLabel) : "Due"} ${due}`
                : invoice.dueDateLabel?.trim() && `${capitalizeLabel(invoice.dueDateLabel)} on receipt`,
              invoice.payrollPeriodName && `Period: ${invoice.payrollPeriodName}`,
              invoice.poReference && `PO / Ref: ${invoice.poReference}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {(issuer || billTo) && (
            <div className="flex flex-wrap gap-x-8 gap-y-2">
              {issuer && <PartyBlock label="From" party={issuer} />}
              {billTo && <PartyBlock label="Bill to" party={billTo} />}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Total due</p>
            <p className="text-lg font-bold text-foreground">
              {formatPortalMoney(invoice.totalDue, invoice.currency)}
            </p>
          </div>
          {invoice.downloadable && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={downloading}
              onClick={handleDownload}
            >
              {downloading ? <Spinner className="size-3.5" /> : <Download className="size-3.5" />}
              PDF
            </Button>
          )}
        </div>
      </header>

      {invoice.items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="px-4 py-2 text-left font-medium">Description</th>
                <th className="px-4 py-2 text-right font-medium">Qty</th>
                <th className="px-4 py-2 text-right font-medium">Rate</th>
                {lineDiscounts && <th className="px-4 py-2 text-right font-medium">Disc.</th>}
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoice.items.map((item, index) => {
                const group = item.groupLabel?.trim() || null
                const previous = index > 0 ? invoice.items[index - 1].groupLabel?.trim() || null : null
                return (
                  <Fragment key={`${invoice.id}-${index}`}>
                    {group && group !== previous && (
                      <tr>
                        <td colSpan={columns} className="px-4 pt-3 pb-1 font-semibold text-foreground">
                          {group}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="px-4 py-2 whitespace-pre-line text-foreground">{item.description}</td>
                      <td className="px-4 py-2 text-right text-muted-foreground">{item.quantity}</td>
                      <td className="px-4 py-2 text-right text-muted-foreground">
                        {formatPortalMoney(item.unitPrice, invoice.currency)}
                      </td>
                      {lineDiscounts && (
                        <td className="px-4 py-2 text-right text-muted-foreground">
                          {(item.discountPercent ?? 0) > 0 ? percent(item.discountPercent ?? 0) : ""}
                        </td>
                      )}
                      <td className="px-4 py-2 text-right font-medium text-foreground">
                        {formatPortalMoney(item.amount, invoice.currency)}
                      </td>
                    </tr>
                  </Fragment>
                )
              })}
            </tbody>
            <tfoot className="border-t border-border">
              <tr>
                <td colSpan={columns - 1} className="px-4 py-2 text-right text-muted-foreground">
                  Subtotal
                </td>
                <td className="px-4 py-2 text-right text-foreground">
                  {formatPortalMoney(invoice.subtotal, invoice.currency)}
                </td>
              </tr>
              {discount > 0 && (
                <tr>
                  <td colSpan={columns - 1} className="px-4 py-2 text-right text-muted-foreground">
                    {(invoice.discountPercent ?? 0) > 0
                      ? `Discount (${percent(invoice.discountPercent ?? 0)})`
                      : "Discount"}
                  </td>
                  <td className="px-4 py-2 text-right text-foreground">
                    -{formatPortalMoney(discount, invoice.currency)}
                  </td>
                </tr>
              )}
              {tax > 0 && (
                <tr>
                  <td colSpan={columns - 1} className="px-4 py-2 text-right text-muted-foreground">
                    {(invoice.taxPercent ?? 0) > 0 ? `Tax (${percent(invoice.taxPercent ?? 0)})` : "Tax"}
                  </td>
                  <td className="px-4 py-2 text-right text-foreground">{formatPortalMoney(tax, invoice.currency)}</td>
                </tr>
              )}
              {deposit > 0 && (
                <tr>
                  <td colSpan={columns - 1} className="px-4 py-2 text-right text-muted-foreground">
                    Less deposit
                  </td>
                  <td className="px-4 py-2 text-right text-foreground">
                    -{formatPortalMoney(deposit, invoice.currency)}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan={columns - 1} className="px-4 py-2 text-right font-semibold text-foreground">
                  Total due
                </td>
                <td className="px-4 py-2 text-right font-bold text-foreground">
                  {formatPortalMoney(invoice.totalDue, invoice.currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {(invoice.notes || invoice.terms) && (
        <div className="flex flex-col gap-3 border-t border-border px-4 py-3">
          {invoice.notes && <TextBlock label="Notes" text={invoice.notes} />}
          {invoice.terms && <TextBlock label="Terms" text={invoice.terms} />}
        </div>
      )}

      {(bank || paymentLink) && <BankDetails billing={bank} paymentLink={paymentLink} />}
    </article>
  )
}

/** "10%" / "7.5%" — as the PDF prints a percent. */
function percent(value: number): string {
  return `${Number(value.toFixed(4))}%`
}

/** The due label as the card words it ("DUE DATE" → "Due date"). */
function capitalizeLabel(label: string): string {
  const lower = label.trim().toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** A From / Bill to block: the name, then the address lines and the email, as the PDF prints them. */
function PartyBlock({ label, party }: { label: string; party: NonNullable<PortalInvoice["billTo"]> }) {
  return (
    <div className="min-w-0 text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{label}</span>
      {party.name && <span> · {party.name}</span>}
      {party.address && <span className="block whitespace-pre-line">{party.address}</span>}
      {party.email && <span className="block">{party.email}</span>}
    </div>
  )
}

function TextBlock({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="text-sm whitespace-pre-line text-foreground">{text}</p>
    </div>
  )
}

function BankDetails({ billing, paymentLink }: { billing: PortalInvoice["billing"]; paymentLink: string | null }) {
  const rows = (
    billing
      ? [
          ["Beneficiary", billing.beneficiaryName],
          ["Bank", billing.bankName],
          ["Account", billing.accountNumber],
          ["SWIFT", billing.swiftCode],
          ["Address", billing.address],
          ["Currency", billing.currency],
        ]
      : []
  ).filter(([, value]) => !!value) as [string, string][]
  // Only an http(s) address becomes a link (validated at issue; anything else prints as text).
  const link = paymentLink?.trim() || null
  const safeLink = link && /^https?:[/][/]/i.test(link) ? link : null

  if (rows.length === 0 && !link) return null

  return (
    <div className="border-t border-border bg-muted/30 px-4 py-3">
      <p className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        Payment details
      </p>
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate text-right font-medium text-foreground">{value}</dd>
          </div>
        ))}
        {link && (
          <div className="flex justify-between gap-4 text-sm sm:col-span-2">
            <dt className="text-muted-foreground">Pay online</dt>
            <dd className="min-w-0 truncate text-right font-medium">
              {safeLink ? (
                <a
                  href={safeLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-ink underline underline-offset-2"
                >
                  {safeLink}
                </a>
              ) : (
                <span className="text-foreground">{link}</span>
              )}
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}
