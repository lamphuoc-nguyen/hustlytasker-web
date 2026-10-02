/**
 * The currencies a client can be billed in — the server's `common.fx.BillingCurrency`, in the order the Pricing picker
 * lists them: the dollar family first, then the rest. Rates are never kept here; they come from `/api/v1/exchange-rates`.
 */
export type BillingCurrencyCode = "USD" | "AUD" | "CAD" | "SGD" | "HKD" | "NZD" | "EUR" | "GBP" | "CNY"

export interface BillingCurrencyInfo {
  code: BillingCurrencyCode
  name: string
  symbol: string
  group: "Dollars" | "Other currencies"
}

export const BILLING_CURRENCIES: BillingCurrencyInfo[] = [
  { code: "USD", name: "US Dollar", symbol: "$", group: "Dollars" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", group: "Dollars" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$", group: "Dollars" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", group: "Dollars" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", group: "Dollars" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", group: "Dollars" },
  { code: "EUR", name: "Euro", symbol: "€", group: "Other currencies" },
  { code: "GBP", name: "Pound Sterling", symbol: "£", group: "Other currencies" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥", group: "Other currencies" },
]

const BY_CODE = new Map(BILLING_CURRENCIES.map((c) => [c.code, c]))

export function billingCurrency(code: string | null | undefined): BillingCurrencyInfo {
  return BY_CODE.get((code ?? "USD").toUpperCase() as BillingCurrencyCode) ?? BILLING_CURRENCIES[0]
}

const AMOUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
const AMOUNT_CENTS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** "A$1,200", "€45.50", "$80" — the currency's own symbol, cents only when there are some. */
export function formatClientPrice(amount: number, code: string | null | undefined): string {
  const { symbol } = billingCurrency(code)
  return `${symbol}${Number.isInteger(amount) ? AMOUNT.format(amount) : AMOUNT_CENTS.format(amount)}`
}
