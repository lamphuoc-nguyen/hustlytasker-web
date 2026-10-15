"use client"

import { useState } from "react"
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
  const deposit = invoiceDepositApplied(invoice)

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
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">{invoice.invoiceNumber}</h2>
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
            {[issued && `Issued ${issued}`, due && `Due ${due}`, invoice.payrollPeriodName && `Period: ${invoice.payrollPeriodName}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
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
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoice.items.map((item, index) => (
                <tr key={`${invoice.id}-${index}`}>
                  <td className="px-4 py-2 text-foreground">{item.description}</td>
                  <td className="px-4 py-2 text-right text-muted-foreground">{item.quantity}</td>
                  <td className="px-4 py-2 text-right text-muted-foreground">
                    {formatPortalMoney(item.unitPrice, invoice.currency)}
                  </td>
                  <td className="px-4 py-2 text-right font-medium text-foreground">
                    {formatPortalMoney(item.amount, invoice.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border">
              <tr>
                <td colSpan={3} className="px-4 py-2 text-right text-muted-foreground">
                  Subtotal
                </td>
                <td className="px-4 py-2 text-right text-foreground">
                  {formatPortalMoney(invoice.subtotal, invoice.currency)}
                </td>
              </tr>
              {deposit > 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-2 text-right text-muted-foreground">
                    Less deposit
                  </td>
                  <td className="px-4 py-2 text-right text-foreground">
                    -{formatPortalMoney(deposit, invoice.currency)}
                  </td>
                </tr>
              )}
              <tr>
                <td colSpan={3} className="px-4 py-2 text-right font-semibold text-foreground">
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

      {invoice.billing && <BankDetails billing={invoice.billing} />}
    </article>
  )
}

function BankDetails({ billing }: { billing: NonNullable<PortalInvoice["billing"]> }) {
  const rows = [
    ["Beneficiary", billing.beneficiaryName],
    ["Bank", billing.bankName],
    ["Account", billing.accountNumber],
    ["SWIFT", billing.swiftCode],
    ["Address", billing.address],
    ["Currency", billing.currency],
  ].filter(([, value]) => !!value) as [string, string][]

  if (rows.length === 0) return null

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
      </dl>
    </div>
  )
}
