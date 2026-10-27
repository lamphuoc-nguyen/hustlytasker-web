import type { ExchangeRates } from "@/lib/api"
import { formatVndRate, groupAmount, parseAmount } from "@/lib/currency"
import { vndPerUnit } from "@/lib/hooks/use-exchange-rates"

/**
 * The amount field of a price and a pay, each in its own billing currency: how it is typed, read back and converted to
 * dong for a preview. The task's Pricing cell and the create forms ("Create several tasks", the wizard's Finance step)
 * share these, so a price typed at create reads, previews and converts exactly as it does in the cell.
 */

// A currency-only edit must preserve the numeric amount, including cents when switching to dong.
// Dong uses dots for grouping and a comma for decimals; the other billing currencies use the reverse.
export function displayAmount(amount: number, code: string): string {
  if (!amount || !Number.isFinite(amount)) return ""
  return new Intl.NumberFormat(code === "VND" ? "vi-VN" : "en-US", { maximumFractionDigits: 2 }).format(amount)
}

export function groupPricingAmount(text: string, code: string): string {
  if (code !== "VND") return groupAmount(text, code)
  return groupAmount(text.replaceAll(".", "").replace(",", "."), "USD")
    .replaceAll(",", "_").replace(".", ",").replaceAll("_", ".")
}

export function readPricingAmount(text: string, code: string): number | null {
  return code === "VND" ? parseAmount(text.replaceAll(".", "").replace(",", "."), "USD") : parseAmount(text, code)
}

/**
 * What a new client price brings in, in dong, at today's rates — the server's arithmetic for a quote it converts
 * (`jobPriceUSD` = the price in US cents, then × the USD rate), so the preview is what gets saved. Null while a rate
 * it needs is missing.
 */
export function quoteVnd(price: number, code: string, rates: ExchangeRates | null): number | null {
  const rate = vndPerUnit(rates, code)
  const usd = vndPerUnit(rates, "USD")
  if (rate == null || usd == null) return null
  return (code === "USD" ? price : Math.round((price * rate * 100) / usd) / 100) * usd
}

/** A new pay in dong, as payroll counts it: dong as it is, any other currency at today's rate in whole dong. */
export function payVnd(amount: number, code: string, rates: ExchangeRates | null): number | null {
  if (code === "VND") return amount
  const rate = vndPerUnit(rates, code)
  return rate != null ? Math.round(amount * rate) : null
}

/** "1 USD = 26.300 đ" for each currency in play (dong needs none, each code once), or null while any rate is missing. */
export function rateParts(rates: ExchangeRates | null, codes: string[]): string[] | null {
  const parts: string[] = []
  for (const code of new Set(codes)) {
    if (code === "VND") continue
    const rate = vndPerUnit(rates, code)
    if (rate == null) return null
    parts.push(`1 ${code} = ${formatVndRate(rate)}`)
  }
  return parts
}
