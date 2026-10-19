"use client"

import type { ClientResponse, InvoiceResponse } from "@/lib/api"

import { InvoiceEditorDialog } from "./invoice-editor/invoice-editor-dialog"
import type { InvoicePdfSource } from "./invoice-editor/invoice-errors"

// The helpers the client sheet, the payments panel and their tests import from here (their historical home).
export {
  depositCapNote,
  formatInvoiceStatus,
  invoiceErrorMessage,
  invoicePeriodFilter,
  type InvoicePdfSource,
} from "./invoice-editor/invoice-errors"

/**
 * Issues a real invoice (`POST .../finance/invoices`) for the client: since the invoice editor (2026-10-19) the invoice
 * is a sheet edited in place — lines from the client's unbilled tasks or typed by hand, discount, tax, deposit, notes,
 * terms — checked against the server's preview as it changes, and created with exactly the body the preview checked.
 * The server claims the tasks, deducts the deposit and emails the client when asked.
 */
export function CreateInvoiceDialog({
  open,
  onOpenChange,
  client,
  workspaceId,
  onCreated,
  onViewInvoice,
  previousInvoices,
  agencyName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  client: ClientResponse
  workspaceId: string
  onCreated: (invoice: InvoiceResponse, pdfSource: InvoicePdfSource | null) => void
  /** "View invoice" in the success toast. */
  onViewInvoice?: (invoiceId: string) => void
  /** The client's invoices (newest first or not): the newest one's addresses, terms and pay link prefill the sheet. */
  previousInvoices?: InvoiceResponse[] | null
  /** The agency's name: the From block opens filled with it. */
  agencyName?: string | null
}) {
  return (
    <InvoiceEditorDialog
      open={open}
      onOpenChange={onOpenChange}
      client={client}
      workspaceId={workspaceId}
      onCreated={onCreated}
      onViewInvoice={onViewInvoice}
      previousInvoices={previousInvoices}
      agencyName={agencyName}
    />
  )
}
