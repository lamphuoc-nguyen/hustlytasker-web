import { BILLING_CURRENCIES } from "@/lib/currency"
import { readPricingAmount } from "@/lib/pricing-amount"
import type { SharedTaskFields } from "@/components/dashboard/create-task/create-task-request"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

/**
 * The create forms' pricing ("Create several tasks", the wizard's Finance step): the client price and the editor pay,
 * each in its own billing currency and exactly as typed (grouped the way that currency is written).
 */
export interface PricingValue {
  clientCurrency: string
  clientPriceText: string
  editorCurrency: string
  editorPayText: string
}

/** What a form opens on, and what every form held before currencies: dollars for the client, dong for the editor. */
export const DEFAULT_PRICING: PricingValue = {
  clientCurrency: "USD",
  clientPriceText: "",
  editorCurrency: "VND",
  editorPayText: "",
}

/** The Pricing cell's own wording for an amount it can't read. */
export const INVALID_AMOUNT = "Enter a valid amount with up to two decimal places."

/** A code the server's BillingCurrency knows — what a stored draft may name. */
export function isBillingCurrency(code: unknown): code is string {
  return typeof code === "string" && BILLING_CURRENCIES.some((c) => c.code === code)
}

/** Both amounts read with readPricingAmount (blank = 0), or null when either is not a valid amount. */
export function readPricing(v: PricingValue): { clientPrice: number; editorAmount: number } | null {
  const clientPrice = readPricingAmount(v.clientPriceText, v.clientCurrency)
  const editorAmount = readPricingAmount(v.editorPayText, v.editorCurrency)
  if (clientPrice == null || editorAmount == null) return null
  return { clientPrice, editorAmount }
}

const isDollarDong = (v: PricingValue) => v.clientCurrency === "USD" && v.editorCurrency === "VND"

/**
 * What a create sends; null = an amount isn't valid (the form shows INVALID_AMOUNT and doesn't submit).
 *
 * Dollars and dong — every form's pricing before currencies, and still the default — send exactly what they always
 * did: `jobPriceUSD` and `wageVND` (whole dong), nothing for a 0, and no new keys, so an older server keeps working.
 * Any other pair sends the Pricing cell's four fields (`UpdateTaskPricingRequest`'s names), amounts as typed, 0
 * included; the server converts them at its current rate (the caller never sends one), exactly as a price set later
 * in the cell. The two kinds are never mixed in one request — the server refuses that.
 */
export function pricingRequest(
  v: PricingValue,
): Pick<SharedTaskFields, "jobPriceUSD" | "wageVND" | "clientCurrency" | "clientPrice" | "editorCurrency" | "editorAmount"> | null {
  const amounts = readPricing(v)
  if (!amounts) return null
  const { clientPrice, editorAmount } = amounts
  if (isDollarDong(v)) {
    return {
      jobPriceUSD: clientPrice > 0 ? clientPrice : undefined,
      wageVND: editorAmount > 0 ? Math.round(editorAmount) : undefined,
    }
  }
  return { clientCurrency: v.clientCurrency, clientPrice, editorCurrency: v.editorCurrency, editorAmount }
}

/**
 * The amounts a price template may save: null unless the client side is dollars and the editor side dong — templates
 * hold only those (`priceUSD` / `wageVND`), and nothing here converts another currency into them.
 */
export function templateAmounts(v: PricingValue): { usd: number; wage: number } | null {
  if (!isDollarDong(v)) return null
  const amounts = readPricing(v)
  if (!amounts) return null
  return { usd: amounts.clientPrice, wage: Math.round(amounts.editorAmount) }
}

/** The wizard's form as a pricing value — its amounts keep their older field names, so older drafts still restore. */
export function wizardPricing(form: CreateTaskFormData): PricingValue {
  return {
    clientCurrency: form.clientCurrency,
    clientPriceText: form.jobPriceUsd,
    editorCurrency: form.editorCurrency,
    editorPayText: form.editorRewardVnd,
  }
}
