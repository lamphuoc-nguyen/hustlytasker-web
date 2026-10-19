import type {
  ApiResponse,
  BillingProfileResponse,
  ClientResponse,
  CreateInvoiceRequest,
  InvoicePreviewResponse,
  InvoiceResponse,
  UnbilledTaskResponse,
} from "@/lib/api"

/**
 * Test-only builders for the invoice editor suites: a client, tasks, bank details, and a fake `invoice-preview` that
 * works the figures out the way the server does (API-CONTRACT §4), so a test can check the paper against "the server".
 */

export function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

export const CLIENT = {
  id: 7,
  name: "Northwind",
  parentId: null,
  status: "ACTIVE",
  tier: "A",
  inputQuality: 4,
  paymentRating: 4,
  depositBalance: 1000,
  acceptsRequests: false,
  brandFolderId: null,
  brandKind: "CLIENT",
  subsidiaries: [
    {
      id: 8,
      name: "Northwind Coffee",
      parentId: 7,
      status: "ACTIVE",
      tier: "A",
      inputQuality: 4,
      paymentRating: 4,
      depositBalance: 0,
      acceptsRequests: false,
      brandFolderId: null,
      subsidiaries: null,
    },
  ],
} as unknown as ClientResponse

export function task(overrides: Partial<UnbilledTaskResponse> = {}): UnbilledTaskResponse {
  return {
    id: "t-1",
    title: "Launch video",
    clientId: 7,
    jobPriceUSD: 300,
    payrollPeriodId: null,
    payrollPeriodName: null,
    ...overrides,
  }
}

export const PROFILE = {
  id: "bp-1",
  profileName: "Main USD account",
  beneficiaryName: "Studio Beneficiary",
  bankName: "Test Bank",
  accountNumber: "000123",
  swiftCode: "TESTUS33",
  address: null,
  currency: "$",
  isDefault: true,
} as unknown as BillingProfileResponse

function round(value: number, scale: number): number {
  const factor = 10 ** scale
  return Math.floor(Number((value * factor).toPrecision(15)) + 0.5) / factor
}

/** The server's preview for `body` (one formula with create): lines, discount, tax, capped deposit, net total due. */
export function fakePreview(
  body: CreateInvoiceRequest,
  options: { balance?: number; agency?: string; issues?: InvoicePreviewResponse["issues"]; bump?: number } = {},
): InvoicePreviewResponse {
  const scale = body.currency && ["VND", "₫", "Đ", "VNĐ"].includes(body.currency.toUpperCase()) ? 0 : 2
  const items = (body.items ?? []).map((item, index) => ({
    taskId: item.taskId ?? null,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountPercent: item.discountPercent ?? null,
    amount: round((item.quantity * item.unitPrice * (100 - (item.discountPercent ?? 0))) / 100, scale),
    sortOrder: index,
    groupLabel: item.groupLabel ?? null,
  }))
  const subtotal = round(
    items.reduce((sum, item) => sum + item.amount, 0) + (options.bump ?? 0),
    scale,
  )
  const discount = body.discountPercent
    ? round((subtotal * body.discountPercent) / 100, scale)
    : round(body.discountAmount ?? 0, scale)
  const tax = round(((subtotal - discount) * (body.taxPercent ?? 0)) / 100, scale)
  const payable = Math.max(0, subtotal - discount + tax)
  const balance = options.balance ?? 1000
  const deposit = Math.max(0, Math.min(body.requestedDepositDeduction, balance, payable))
  const lined = new Set(items.map((item) => item.taskId).filter(Boolean))
  return {
    items,
    subtotalAmount: subtotal,
    discountPercent: body.discountPercent ?? null,
    discountAmount: discount,
    taxPercent: body.taxPercent ?? 0,
    taxAmount: tax,
    amountBeforeDeposit: payable,
    requestedDepositDeduction: body.requestedDepositDeduction,
    currentDepositBalance: balance,
    expectedDepositDeduction: deposit,
    totalDue: Math.max(0, round(payable - deposit, scale)),
    payrollPeriodId: body.payrollPeriodId ?? null,
    payrollPeriodName: body.payrollPeriodId ? "October 2026" : null,
    currency: body.currency ?? "$",
    currencyScale: scale,
    invoiceNumber: body.invoiceNumber ?? null,
    issueDate: body.issueDate ?? "2026-10-19T00:00:00",
    defaultIssuerName: options.agency ?? "Acme Studio",
    defaultBillToName: "Northwind",
    unlinedTaskIds: body.taskIds.filter((id) => !lined.has(id)),
    issues: options.issues ?? [],
  }
}

export function createdInvoice(body: CreateInvoiceRequest, overrides: Partial<InvoiceResponse> = {}): InvoiceResponse {
  const preview = fakePreview(body)
  return {
    id: "inv-1",
    invoiceNumber: body.invoiceNumber ?? "INV-2026-1A2B3C4D",
    clientId: body.clientId,
    workspaceId: "ws-1",
    createdBy: "u-1",
    issueDate: body.issueDate ?? "2026-10-19T00:00:00",
    dueDate: body.dueDate ?? null,
    subtotalAmount: preview.subtotalAmount,
    depositDeducted: body.requestedDepositDeduction,
    clientDepositDeducted: preview.expectedDepositDeduction,
    totalDue: preview.totalDue,
    status: "SENT",
    payrollPeriodId: body.payrollPeriodId ?? null,
    payrollPeriodName: null,
    items: preview.items.map((item, index) => ({
      id: `item-${index}`,
      taskId: item.taskId,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent ?? null,
      amount: item.amount,
      sortOrder: index,
      groupLabel: null,
    })),
    ...overrides,
  }
}
