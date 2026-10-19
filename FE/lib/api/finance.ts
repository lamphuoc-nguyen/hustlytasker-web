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
  PayrollPeriodFilter,
  RecordPaymentRequest,
  UnbilledTaskResponse,
} from "./types";

/** `recordPayment` against an invoice that was voided (QA VQ-02): nothing is recorded. */
export const FINANCE_INVOICE_VOID_NO_PAYMENT = 1593;

/**
 * `recordPayment` with an `Idempotency-Key` that already recorded a payment with other details (QA VQ-03, HTTP 409):
 * nothing is recorded. The next submission needs a new key.
 */
export const FINANCE_PAYMENT_KEY_REUSED = 1600;

/** `previewInvoice` / `createInvoice` with a task that was cancelled or archived (QA VQ-06): nothing is billed. */
export const FINANCE_TASK_NOT_BILLABLE = 1602;

/**
 * `previewInvoice` / `createInvoice` with `payrollPeriodId` while a selected task is in another period or in none
 * (round B): nothing is billed — reload the unbilled list for that period.
 */
export const FINANCE_TASK_PERIOD_MISMATCH = 1608;

// ─── Invoice editor (V99) — what preview / create refuse about the sheet itself. ───

/** No line at all (`items: []`, or neither items nor tasks). */
export const FINANCE_INVOICE_NO_LINES = 1628;
/** HTTP 409 — the custom invoice number is already used (in any workspace); `data.invoiceNumber`. */
export const FINANCE_INVOICE_NUMBER_TAKEN = 1629;
/** A line's task isn't one of `taskIds`, or a blank description / quantity / price / discount out of range; `data.items[i]…`. */
export const FINANCE_INVOICE_LINE_INVALID = 1630;
/** The due day is before the issue day; `data.dueDate`. */
export const FINANCE_INVOICE_DUE_BEFORE_ISSUE = 1631;
/** `discountAmount` is more than the subtotal; `data.discountAmount`. */
export const FINANCE_INVOICE_DISCOUNT_TOO_LARGE = 1632;
/** A malformed invoice number, payment link, currency, email, or an issue date outside ±366 days; `data.<path>`. */
export const FINANCE_INVOICE_FIELD_INVALID = 1633;
/** HTTP 409 — an `Idempotency-Key` reused with another body: nothing is created. The next attempt needs a new key. */
export const FINANCE_INVOICE_KEY_REUSED = 1634;

function financePath(workspaceId: string): string {
  return `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/finance`;
}

/** `?clientId=…[&periodId=…]` — `periodId` left out when not given (= every period). */
function clientQuery(clientId: number, periodId?: PayrollPeriodFilter): string {
  const search = new URLSearchParams({ clientId: String(clientId) });
  if (periodId) search.set("periodId", periodId);
  return `?${search.toString()}`;
}

/**
 * Tasks not on any invoice yet, across the client and its sub-clients. `jobPriceUSD` can be null. Round B `periodId`:
 * a period id of this workspace (any status), `"none"` (tasks without a period) or `"all"` / absent (every period);
 * an unknown or foreign id is 404 / 1603.
 */
export async function getUnbilledTasks(
  workspaceId: string,
  clientId: number,
  periodId?: PayrollPeriodFilter,
): Promise<ApiResponse<UnbilledTaskResponse[]>> {
  return apiFetch<UnbilledTaskResponse[]>(
    `${financePath(workspaceId)}/unbilled-tasks${clientQuery(clientId, periodId)}`,
  );
}

/**
 * Read-only totals for a would-be invoice — the same maths `createInvoice` commits, at today's deposit balance:
 * `expectedDepositDeduction` is what the deposit will cover and `totalDue` is already net of it.
 */
export async function previewInvoice(
  workspaceId: string,
  payload: CreateInvoiceRequest,
): Promise<ApiResponse<InvoicePreviewResponse>> {
  return apiFetch<InvoicePreviewResponse>(`${financePath(workspaceId)}/invoice-preview`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * The editor's PDF of a sheet not issued yet (V99): the same checks and figures as `previewInvoice`, printed as the client
 * would get it with a grey PREVIEW stamp (number = the custom one, else "DRAFT"). Nothing is written. Shares the PDF rate
 * limit (10 per 5 minutes) — call it on a click only.
 */
export async function previewInvoicePdf(workspaceId: string, payload: CreateInvoiceRequest): Promise<Blob> {
  return apiFetchBlob(`${financePath(workspaceId)}/invoice-preview/pdf`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Issues the invoice: claims the tasks, deducts the deposit (never more than the amount payable or the balance), and
 * emails `clientEmail` if set. The returned `totalDue` is already net of the deposit actually used. Rate limited.
 *
 * `idempotencyKey` (V99) goes out as the `Idempotency-Key` header and names ONE Create click: sent again with the same
 * body, the server answers with the invoice it already created (nothing claimed, deducted or emailed twice); with
 * another body it refuses (`FINANCE_INVOICE_KEY_REUSED`). Without a key every call creates an invoice.
 */
export async function createInvoice(
  workspaceId: string,
  payload: CreateInvoiceRequest,
  idempotencyKey?: string,
): Promise<ApiResponse<InvoiceResponse>> {
  return apiFetch<InvoiceResponse>(`${financePath(workspaceId)}/invoices`, {
    method: "POST",
    ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    body: JSON.stringify(payload),
  });
}

/**
 * A client's invoices, newest issue date first. Round B `periodId`: the same filter as `getUnbilledTasks` (`"none"` =
 * invoices without a period); rows carry `payrollPeriodId` / `payrollPeriodName`.
 */
export async function getClientInvoices(
  workspaceId: string,
  clientId: number,
  periodId?: PayrollPeriodFilter,
): Promise<ApiResponse<InvoiceResponse[]>> {
  return apiFetch<InvoiceResponse[]>(`${financePath(workspaceId)}/invoices${clientQuery(clientId, periodId)}`);
}

/**
 * Voids an invoice: its tasks become billable again and any deposit it used is refunded. Refused with 1211 while the
 * invoice is paid or still has payments recorded against it (delete them first). Rate limited.
 */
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

/**
 * Records a payment, optionally against one of this client's invoices. That invoice becomes PAID once its payments
 * add up to its `totalDue` and stays SENT until then; a voided invoice is refused (`FINANCE_INVOICE_VOID_NO_PAYMENT`)
 * and an invoice of another client is not found (1362). Rate limited.
 *
 * `idempotencyKey` (QA VQ-03) names ONE submission and goes out as the `Idempotency-Key` header: sent again with the
 * same payload, the server answers with the payment it already recorded instead of recording a second one; with a
 * different payload it refuses (`FINANCE_PAYMENT_KEY_REUSED`). Use a fresh UUID per payment the user means to record,
 * and the same one to retry it. Without a key every call records a payment.
 */
export async function recordPayment(
  workspaceId: string,
  payload: RecordPaymentRequest,
  idempotencyKey?: string,
): Promise<ApiResponse<PaymentResponse>> {
  return apiFetch<PaymentResponse>(`${financePath(workspaceId)}/payments`, {
    method: "POST",
    ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    body: JSON.stringify(payload),
  });
}

/**
 * Deletes a payment for good. Its invoice's status is worked out again from the payments left: back to SENT when they
 * no longer cover the total due (a voided invoice stays VOID). Rate limited.
 */
export async function deletePayment(workspaceId: string, paymentId: string): Promise<ApiResponse<null>> {
  return apiFetch<null>(`${financePath(workspaceId)}/payments/${encodeURIComponent(paymentId)}`, {
    method: "DELETE",
  });
}

/**
 * Renders an invoice PDF. When `invoiceNumber` names an invoice issued in this workspace, the server builds the PDF
 * from that stored invoice (its own lines, totals and the issuer name frozen when it was issued) and ignores the
 * figures sent; a voided one prints as VOID with nothing due (QA VQ-07). An unknown number renders exactly the data
 * sent. The request still needs at least one item. Workspace ADMIN; works even while the plan is locked. Rate limited.
 */
export async function generateInvoicePdf(payload: GenerateInvoicePdfRequest): Promise<Blob> {
  return apiFetchBlob("/api/v1/finance/invoices/generate-pdf", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
