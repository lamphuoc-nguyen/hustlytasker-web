/**
 * The currencies a client can be billed in and an editor can be paid in — the server's `common.fx.BillingCurrency`,
 * in the order the pickers list them: dong, the dollar family, then the rest. Rates are never kept here; they come from
 * `/api/v1/exchange-rates`.
 */
export type BillingCurrencyCode = "VND" | "USD" | "AUD" | "CAD" | "SGD" | "HKD" | "NZD" | "EUR" | "GBP" | "CNY"

export interface BillingCurrencyInfo {
  code: BillingCurrencyCode
  name: string
  symbol: string
  group: "Local" | "Dollars" | "Other currencies"
}

export const BILLING_CURRENCIES: BillingCurrencyInfo[] = [
  { code: "VND", name: "Vietnamese Dong", symbol: "đ", group: "Local" },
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

/** The dong's sign wherever the app writes one (field adornments, "1.500.000 đ"): "đ", never "₫". */
export const DONG_SYMBOL = "đ"

export const BILLING_CURRENCY_GROUPS = ["Local", "Dollars", "Other currencies"] as const

const BY_CODE = new Map(BILLING_CURRENCIES.map((c) => [c.code, c]))

export function billingCurrency(code: string | null | undefined): BillingCurrencyInfo {
  return BY_CODE.get((code ?? "USD").toUpperCase() as BillingCurrencyCode) ?? BILLING_CURRENCIES[1]
}

const AMOUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
const AMOUNT_CENTS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const DONG = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

/**
 * THE dong format of the whole web app (owner decision 2026-10-20): "1.500.000 đ" — whole units, dots every three digits,
 * " đ" after the number; never "₫". Every dong figure on screen goes through here (`formatMoney(x, "VND")` included). The
 * currency stays "VND" in data and requests — only the text shown changes.
 */
export function formatVnd(amount: number): string {
  return `${DONG.format(Math.round(amount))} đ`
}

const DONG_RATE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 })

/**
 * An exchange rate in dong per unit: "25.822,18 đ" — the dong format, but with the rate's own decimals.
 *
 * QA S5 (BUG-S5-006): rates ran through {@link formatVnd}, which rounds to whole dong, so the screen said
 * "1 USD = 25.822 đ" beside a revenue of 2.582.218 đ for $100 — a reader checking the arithmetic lands 18 đ out and
 * cannot tell whether the rate or the total is wrong. The figures were right all along; only the rate was shown too
 * coarsely to check them with. Amounts are unaffected: they keep the whole-dong format (owner decision 2026-10-20).
 */
export function formatVndRate(rate: number): string {
  return `${DONG_RATE.format(rate)} đ`
}

/** The ways a dong is written in a billing profile or on an invoice: the code and the symbols (đ, ₫, VNĐ), any case. */
const DONG_MARKS = new Set(["VND", "₫", "Đ", "VNĐ"])

/** True for the dong, however it was written ("VND", "₫", "đ", "VNĐ"); false for blank or any other currency. */
export function isDongCurrency(currency: string | null | undefined): boolean {
  return !!currency && DONG_MARKS.has(currency.trim().toUpperCase())
}

/** "1.500.000 đ", "A$1,200", "€45.50" — dong grouped with dots and no decimals; others with cents only when present. */
export function formatMoney(amount: number, code: string | null | undefined): string {
  const { code: c, symbol } = billingCurrency(code)
  if (c === "VND") return formatVnd(amount)
  return `${symbol}${Number.isInteger(amount) ? AMOUNT.format(amount) : AMOUNT_CENTS.format(amount)}`
}

/**
 * The billing currency a printed or stored currency names ("$" → USD, "€" → EUR, "AUD" → AUD, "VNĐ" → VND), or null when
 * it names none. Invoices and billing profiles store the symbol ("A$") or the code; both are read here.
 */
export function currencyCodeOf(printed: string | null | undefined): BillingCurrencyCode | null {
  const value = printed?.trim()
  if (!value) return null
  if (isDongCurrency(value)) return "VND"
  if (value.toUpperCase() === "US$") return "USD"
  const byCode = BILLING_CURRENCIES.find((c) => c.code === value.toUpperCase())
  if (byCode) return byCode.code
  return BILLING_CURRENCIES.find((c) => c.symbol === value)?.code ?? null
}

/**
 * An invoice figure in its own currency, as the invoice is written: the dong "1.500.000 đ"; every other currency with its
 * symbol and cents, grouped — "A$1,250.00", "€980.00", "£75.50", "S$1,000.00", "$45.00". A currency the app doesn't know
 * is printed before the number the way the PDF prints it ("RM1,250.00"); none at all leaves the bare number.
 */
export function formatInvoiceMoney(amount: number, currency: string | null | undefined): string {
  if (isDongCurrency(currency)) return formatVnd(amount)
  const code = currencyCodeOf(currency)
  const prefix = code ? billingCurrency(code).symbol : (currency ?? "").trim()
  return `${amount < 0 ? "-" : ""}${prefix}${AMOUNT_CENTS.format(Math.abs(amount))}`
}

/** @deprecated name kept for older callers — same as {@link formatMoney}. */
export const formatClientPrice = formatMoney

/** While typing dong: "1250000" → "1.250.000" — digits only, dots every three. */
export function groupDong(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 15)
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
}

/**
 * What a dong field keeps while it is being typed in: a dong amount is grouped ("1250000" → "1.250.000",
 * "1.250.000" → itself), and anything else is kept exactly as typed, bounded.
 *
 * QA S5 (BUG-S5-013, BUG-S5-024): {@link groupDong} alone deletes everything that is not a digit, which turns "abc"
 * into a blank field read back as 0, and "1500000.5" into "15.000.005". A field that keeps what was typed can be told
 * it is not an amount; one that quietly rewrites it cannot.
 */
export function groupDongTyped(raw: string): string {
  const compact = raw.replace(/[\s,]/g, "")
  const groupable = /^\d*$/.test(compact) || /^\d{1,3}(\.\d{3})+$/.test(compact)
  return groupable ? groupDong(compact) : raw.slice(0, 24)
}

/** While typing any other currency: "1250.5" → "1,250.5" — commas every three, at most two decimals. */
export function groupDecimal(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  const intPart = whole.replace(/^0+(?=\d)/, "").slice(0, 13).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return rest.length > 0 ? `${intPart || "0"}.${rest.join("").slice(0, 2)}` : intPart
}

/** Groups what was typed the way `code` is written. */
export function groupAmount(raw: string, code: string): string {
  return billingCurrency(code).code === "VND" ? groupDong(raw) : groupDecimal(raw)
}

/**
 * Reads a grouped amount back: blank is 0, null when it isn't a valid amount for `code`.
 *
 * QA S5 (BUG-S5-013, BUG-S5-024): in a dong amount a dot GROUPS — it is never a decimal point, the dong having no
 * minor unit. Every separator used to be stripped before the digits were read, so "1500000.5" came back as
 * **15000005** (a dong rate typed with a decimal silently became ten times the amount) and the fields that show
 * "Enter a whole number of dong" for a null never got one.
 */
export function parseAmount(raw: string, code: string): number | null {
  if (billingCurrency(code).code === "VND") {
    const cleaned = raw.replace(/[\s,₫đ]/g, "")
    if (cleaned === "") return 0
    if (/^\d+$/.test(cleaned)) return Number(cleaned)
    return /^\d{1,3}(\.\d{3})+$/.test(cleaned) ? Number(cleaned.replaceAll(".", "")) : null
  }
  const cleaned = raw.replace(/[\s,]/g, "")
  if (cleaned === "") return 0
  return /^\d+(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : null
}
