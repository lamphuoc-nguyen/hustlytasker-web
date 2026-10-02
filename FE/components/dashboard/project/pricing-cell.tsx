"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import {
  BILLING_CURRENCIES,
  BILLING_CURRENCY_GROUPS,
  billingCurrency,
  formatMoney,
  groupAmount,
  parseAmount,
} from "@/lib/currency"
import { useExchangeRates, vndPerUnit } from "@/lib/hooks/use-exchange-rates"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface TaskPricing {
  /** The currency the client is billed in, and what they pay in it — agency revenue, admin-only. */
  clientCurrency: string
  clientPrice: number
  /** The currency the editor is paid in, and their pay in it — converted to dong for payroll by the server. */
  editorCurrency: string
  editorAmount: number
}

interface PricingCellProps {
  /** Null for a non-admin: the client's price is the agency's revenue (HustlyTasker's rule). */
  clientPrice: number | null
  clientCurrency: string
  /** The same price in US dollars, and the VND per dollar it was converted at — what the stored profit uses. */
  clientUSD: number | null
  usdRate: number | null
  /** The editor's pay as agreed (its currency and amount), and in dong as payroll counts it. Null unless the caller is
   *  an admin or the task's own editor. */
  editorAmount: number | null
  editorCurrency: string
  editorVND: number | null
  /** Workspace ADMIN+ edit; everyone else reads what they're allowed to see. */
  canEdit: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (pricing: TaskPricing) => Promise<string | null>
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)
const RATE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

// No flag emoji: Windows renders them as two letters ("US"). The currency's own symbol says it instead.
const CURRENCY_ITEMS = BILLING_CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }))

/** Re-writes a typed amount for another currency: same number, the new currency's grouping (dong drops cents). */
function regroup(text: string, from: string, to: string): string {
  const amount = parseAmount(text, from)
  if (!amount) return ""
  return groupAmount(String(to === "VND" ? Math.round(amount) : amount), to)
}

/** One amount with its currency: the picker (dong, dollars, the rest) and the field, grouped as you type. */
function MoneyField({
  label,
  currency,
  value,
  autoFocus,
  onCurrencyChange,
  onValueChange,
  hint,
}: {
  label: string
  currency: string
  value: string
  autoFocus?: boolean
  onCurrencyChange: (code: string) => void
  onValueChange: (text: string) => void
  hint?: string | null
}) {
  const symbol = billingCurrency(currency).symbol
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <Select items={CURRENCY_ITEMS} value={currency} onValueChange={(v) => v && onCurrencyChange(v)}>
          <SelectTrigger aria-label={`${label} currency`} className="h-8 w-[6.5rem] shrink-0 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BILLING_CURRENCY_GROUPS.map((group) => (
              <SelectGroup key={group}>
                <div className="px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground">{group}</div>
                {BILLING_CURRENCIES.filter((c) => c.group === group).map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    <span className="flex items-center gap-2">
                      <span className="w-8 shrink-0 text-muted-foreground" aria-hidden="true">
                        {c.symbol}
                      </span>
                      <span className="w-9 shrink-0 font-medium">{c.code}</span>
                      <span className="text-muted-foreground">{c.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">{label}</span>
          <span className="pointer-events-none absolute left-2 text-sm text-muted-foreground">{symbol}</span>
          <input
            autoFocus={autoFocus}
            inputMode={currency === "VND" ? "numeric" : "decimal"}
            value={value}
            onChange={(e) => onValueChange(groupAmount(e.target.value, currency))}
            placeholder="0"
            style={{ paddingLeft: `${symbol.length * 0.55 + 0.75}rem` }}
            className="h-8 w-full rounded-md border bg-background pr-2 text-sm tabular-nums outline-none focus-visible:border-ring"
          />
        </label>
      </div>
      {hint && <span className="text-[11px] text-muted-foreground">{hint}</span>}
    </div>
  )
}

/**
 * The task list's Pricing column, after HustlyTasker's finance card: what the client pays and what the editor earns,
 * each in its own currency (dong included), with the editor's share of the price. An admin clicks the cell to change
 * them; the server converts both at its live rate, recomputes the profit, and refuses money changes once payroll is
 * closed.
 */
export default function PricingCell({
  clientPrice,
  clientCurrency,
  clientUSD,
  usdRate,
  editorAmount,
  editorCurrency,
  editorVND,
  canEdit,
  onSave,
}: PricingCellProps) {
  const [open, setOpen] = useState(false)
  const [currency, setCurrency] = useState(clientCurrency)
  const [price, setPrice] = useState("")
  const [payCurrency, setPayCurrency] = useState(editorCurrency)
  const [pay, setPay] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rates = useExchangeRates(open)

  // What the client pays in VND as stored (the rate it was converted at), and the editor's share of it.
  const storedRevenueVnd = clientUSD != null && usdRate != null ? clientUSD * usdRate : null
  const storedShare = storedRevenueVnd != null && editorVND != null ? percent(editorVND, storedRevenueVnd) : null
  const hasPrice = clientPrice != null && clientPrice > 0
  const hasPay = editorAmount != null && editorAmount > 0

  const summary = (
    <span className="flex min-w-0 flex-col items-start leading-tight">
      {clientPrice != null && (
        <span className={cn("truncate text-sm font-medium tabular-nums", !hasPrice && "text-muted-foreground")}>
          {hasPrice ? formatMoney(clientPrice, clientCurrency) : `${billingCurrency(clientCurrency).symbol} —`}
        </span>
      )}
      {editorAmount != null ? (
        <span className="flex items-center gap-1 truncate text-xs tabular-nums text-muted-foreground">
          {hasPay ? formatMoney(editorAmount, editorCurrency) : `${billingCurrency(editorCurrency).symbol} —`}
          {hasPrice && hasPay && storedShare != null && (
            <span
              className={cn(
                "rounded px-1 text-[10px] font-semibold",
                storedShare > 100 ? "bg-destructive/15 text-destructive" : "bg-primary/10 text-primary"
              )}
              title="Editor's share of the client price"
            >
              {storedShare}%
            </span>
          )}
        </span>
      ) : (
        clientPrice == null && <span className="text-sm text-muted-foreground">—</span>
      )}
    </span>
  )

  if (!canEdit) return summary

  // ---- the edit popover: the same arithmetic the server does, so the preview is what gets saved ----
  const draftPrice = parseAmount(price, currency)
  const draftPay = parseAmount(pay, payCurrency)
  const usdLive = vndPerUnit(rates, "USD")
  const clientRate = vndPerUnit(rates, currency)
  const payRate = vndPerUnit(rates, payCurrency)
  // An unchanged quote keeps the rate it was converted at; a new one converts at today's rate.
  const sameQuote = hasPrice && currency === clientCurrency && draftPrice === clientPrice
  const draftRevenueVnd =
    draftPrice == null
      ? null
      : sameQuote && storedRevenueVnd != null
        ? storedRevenueVnd
        : clientRate != null && usdLive != null
          ? (currency === "USD" ? draftPrice : Math.round((draftPrice * clientRate * 100) / usdLive) / 100) * usdLive
          : null
  const samePay = hasPay && payCurrency === editorCurrency && draftPay === editorAmount
  const draftPayVnd =
    draftPay == null
      ? null
      : payCurrency === "VND"
        ? draftPay
        : samePay && editorVND != null
          ? editorVND
          : payRate != null
            ? Math.round(draftPay * payRate)
            : null
  const draftProfit = draftRevenueVnd != null && draftPayVnd != null ? draftRevenueVnd - draftPayVnd : null
  const share = draftRevenueVnd != null && draftPayVnd != null ? percent(draftPayVnd, draftRevenueVnd) : null
  const overBudget = draftProfit != null && draftProfit < 0

  function openWith(next: boolean) {
    if (next) {
      setCurrency(clientCurrency)
      setPrice(clientPrice ? groupAmount(String(clientPrice), clientCurrency) : "")
      setPayCurrency(editorCurrency)
      setPay(editorAmount ? groupAmount(String(editorAmount), editorCurrency) : "")
      setError(null)
    }
    setOpen(next)
  }

  async function save() {
    if (saving) return
    if (draftPrice === null || draftPay === null) {
      setError("Numbers only — dong is a whole amount, other currencies may have cents.")
      return
    }
    if (
      currency === clientCurrency &&
      draftPrice === (clientPrice ?? 0) &&
      payCurrency === editorCurrency &&
      draftPay === (editorAmount ?? 0)
    ) {
      setOpen(false)
      return
    }
    setSaving(true)
    const failure = await onSave({
      clientCurrency: currency,
      clientPrice: draftPrice,
      editorCurrency: payCurrency,
      editorAmount: draftPay,
    })
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setOpen(false)
  }

  // Today's rates for the currencies in play (dong needs none), or nothing to say when both sides are dong.
  const ratesInPlay = [...new Set([currency, payCurrency, "USD"])].filter((code) => code !== "VND")
  const rateParts = ratesInPlay
    .map((code) => {
      const r = vndPerUnit(rates, code)
      return r != null ? `1 ${code} = ${RATE.format(r)} đ` : null
    })
    .filter(Boolean)
  const rateLine = sameQuote && usdRate
    ? `Client price kept at its rate: 1 USD = ${RATE.format(usdRate)} đ`
    : rateParts.length > 0
      ? `${rateParts.join(" · ")} · ${rates?.live ? "live rate" : "fallback rate"}`
      : rates
        ? null
        : "Loading today's rate…"

  return (
    <Popover open={open} onOpenChange={openWith}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Edit pricing"
            title="Edit pricing"
            className="flex w-full min-w-0 items-center rounded-md px-1.5 py-1 text-left hover:bg-muted"
          />
        }
      >
        {hasPrice || hasPay ? summary : <span className="text-xs text-muted-foreground">Set price</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <p className="text-sm font-semibold">Pricing</p>

          <MoneyField
            label="Client"
            autoFocus
            currency={currency}
            value={price}
            onCurrencyChange={(c) => {
              setPrice(regroup(price, currency, c))
              setCurrency(c)
            }}
            onValueChange={(t) => {
              setPrice(t)
              if (error) setError(null)
            }}
            hint={currency !== "VND" && draftRevenueVnd != null && draftPrice ? `≈ ${formatVnd(draftRevenueVnd)}` : null}
          />
          <MoneyField
            label="Editor"
            currency={payCurrency}
            value={pay}
            onCurrencyChange={(c) => {
              setPay(regroup(pay, payCurrency, c))
              setPayCurrency(c)
            }}
            onValueChange={(t) => {
              setPay(t)
              if (error) setError(null)
            }}
            hint={payCurrency !== "VND" && draftPayVnd != null && draftPay ? `≈ ${formatVnd(draftPayVnd)}` : null}
          />

          {/* The editor's share of what the client pays, and what the agency keeps — HustlyTasker's payout bar. */}
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-2.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-muted-foreground">Editor payout</span>
              <span className={cn("font-semibold tabular-nums", overBudget ? "text-destructive" : "text-foreground")}>
                {share != null ? `${share}%` : "—"}
              </span>
            </div>
            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={share != null ? `Editor ${share}% of the client price` : "No price yet"}
            >
              {share != null && (
                <>
                  <div
                    className={cn("h-full transition-[width] duration-300", overBudget ? "bg-destructive" : "bg-primary")}
                    style={{ width: `${Math.min(share, 100)}%` }}
                  />
                  {!overBudget && <div className="h-full flex-1 bg-emerald-500/70" />}
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2 rounded-full bg-primary" aria-hidden="true" /> Editor
                <span className="ml-1.5 size-2 rounded-full bg-emerald-500/70" aria-hidden="true" /> Agency
              </span>
              <span>{draftRevenueVnd != null ? `Client ≈ ${formatVnd(draftRevenueVnd)}` : "Loading rate…"}</span>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
              <span className="text-muted-foreground">Profit</span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  draftProfit == null
                    ? "text-muted-foreground"
                    : overBudget
                      ? "text-destructive"
                      : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                {draftProfit != null ? formatVnd(draftProfit) : "—"}
              </span>
            </div>
            {overBudget && (
              <p className="text-[11px] text-destructive">The editor is paid more than the client pays for this task.</p>
            )}
          </div>

          {rateLine && <p className="text-[11px] text-muted-foreground">{rateLine}</p>}

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
