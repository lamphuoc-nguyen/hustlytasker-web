/**
 * financeService — typed wrappers around /api/v1/workspaces/{id}/finance
 * (F12 invoicing). Every endpoint needs workspace ADMIN. Creating an invoice
 * also needs the plan's `INVOICING` feature and monthly invoice quota, and
 * billing-profile writes need Profile ADMIN.
 */

import { apiFetch, apiFetchBlob } from "./client";
import type {
  ApiResponse,
  BillingProfileRequest,
  BillingProfileResponse,
  CreateInvoiceRequest,
  GenerateInvoicePdfRequest,
  InvoicePreviewResponse,
  InvoiceResponse,
  PaymentResponse,
  RecordPaymentRequest,
  UnbilledTaskResponse,
} from "./types";

function financePath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/finance`;
}

/** Tasks not on any invoice yet, across the client and its sub-clients. `jobPriceUSD` can be null. */
export async function getUnbilledTasks(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<UnbilledTaskResponse[]>> {
  return apiFetch<UnbilledTaskResponse[]>(`${financePath(workspaceId)}/unbilled-tasks?clientId=${clientId}`);
}

/** Read-only totals for a would-be invoice — the same maths `createInvoice` commits. */
export async function previewInvoice(
  workspaceId: string,
  payload: CreateInvoiceRequest,
): Promise<ApiResponse<InvoicePreviewResponse>> {
  return apiFetch<InvoicePreviewResponse>(`${financePath(workspaceId)}/invoice-preview`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Issues the invoice: claims the tasks, deducts the deposit, and emails `clientEmail` if set. Rate limited. */
export async function createInvoice(
  workspaceId: string,
  payload: CreateInvoiceRequest,
): Promise<ApiResponse<InvoiceResponse>> {
  return apiFetch<InvoiceResponse>(`${financePath(workspaceId)}/invoices`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getClientInvoices(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<InvoiceResponse[]>> {
  return apiFetch<InvoiceResponse[]>(`${financePath(workspaceId)}/invoices?clientId=${clientId}`);
}

/** Voids an invoice: its tasks become billable again and any deposit it used is refunded. Rate limited. */
export async function voidInvoice(
  workspaceId: string,
  invoiceId: string,
): Promise<ApiResponse<InvoiceResponse>> {
  return apiFetch<InvoiceResponse>(
    `${financePath(workspaceId)}/invoices/${encodeURIComponent(invoiceId)}/void`,
    { method: "POST" },
  );
}

export async function getBillingProfiles(
  workspaceId: string,
): Promise<ApiResponse<BillingProfileResponse[]>> {
  return apiFetch<BillingProfileResponse[]>(`${financePath(workspaceId)}/billing-profiles`);
}

export async function createBillingProfile(
  workspaceId: string,
  payload: BillingProfileRequest,
): Promise<ApiResponse<BillingProfileResponse>> {
  return apiFetch<BillingProfileResponse>(`${financePath(workspaceId)}/billing-profiles`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Replaces a set of bank details (send every field). Profile ADMIN, rate limited. */
export async function updateBillingProfile(
  workspaceId: string,
  billingProfileId: string,
  payload: BillingProfileRequest,
): Promise<ApiResponse<BillingProfileResponse>> {
  return apiFetch<BillingProfileResponse>(
    `${financePath(workspaceId)}/billing-profiles/${encodeURIComponent(billingProfileId)}`,
    { method: "PUT", body: JSON.stringify(payload) },
  );
}

/** Deletes a set of bank details. Invoices already issued keep what they printed. Profile ADMIN, rate limited. */
export async function deleteBillingProfile(
  workspaceId: string,
  billingProfileId: string,
): Promise<ApiResponse<null>> {
  return apiFetch<null>(
    `${financePath(workspaceId)}/billing-profiles/${encodeURIComponent(billingProfileId)}`,
    { method: "DELETE" },
  );
}

// ─── Payments (F14 cluster 4) ───

/** Payments recorded for a client, as the ledger. (`/payments/ledger` returns the same list.) Workspace ADMIN. */
export async function getClientPayments(
  workspaceId: string,
  clientId: number,
): Promise<ApiResponse<PaymentResponse[]>> {
  return apiFetch<PaymentResponse[]>(`${financePath(workspaceId)}/payments?clientId=${clientId}`);
}

/** Records a payment; if `invoiceId` is one of this client's invoices it's marked PAID. Rate limited. */
export async function recordPayment(
  workspaceId: string,
  payload: RecordPaymentRequest,
): Promise<ApiResponse<PaymentResponse>> {
  return apiFetch<PaymentResponse>(`${financePath(workspaceId)}/payments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Deletes a payment for good. An invoice it marked PAID stays PAID. Rate limited. */
export async function deletePayment(workspaceId: string, paymentId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${financePath(workspaceId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: "DELETE",
  });
}

/**
 * Renders an invoice PDF from exactly the data sent (nothing is read from the saved invoice, which doesn't keep
 * its line items in any readable form). Workspace ADMIN; works even while the plan is locked. Rate limited.
 */
export async function generateInvoicePdf(payload: GenerateInvoicePdfRequest): Promise<Blob> {
  return apiFetchBlob("/api/v1/finance/invoices/generate-pdf", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
