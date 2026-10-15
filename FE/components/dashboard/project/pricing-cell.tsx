"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import { billingCurrency, formatMoney, groupAmount, parseAmount } from "@/lib/currency"
import { useExchangeRates, vndPerUnit } from "@/lib/hooks/use-exchange-rates"
import { CurrencySelect } from "@/components/dashboard/currency-select"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { TaskPricing, TaskPricingFields } from "@/lib/task-pricing"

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
  /** Only visible, selected tasks are included; editing an unselected row still edits one task. */
  taskCount?: number
  /** Resolves to an error message, or null once saved. */
  onSave: (pricing: TaskPricing, fields: TaskPricingFields) => Promise<string | null>
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)
const RATE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

// A currency-only edit must preserve the numeric amount, including cents when switching to dong.
// Dong uses dots for grouping and a comma for decimals; the other billing currencies use the reverse.
function displayAmount(amount: number, code: string): string {
  if (!amount || !Number.isFinite(amount)) return ""
  return new Intl.NumberFormat(code === "VND" ? "vi-VN" : "en-US", { maximumFractionDigits: 2 }).format(amount)
}

function groupPricingAmount(text: string, code: string): string {
  if (code !== "VND") return groupAmount(text, code)
  return groupAmount(text.replaceAll(".", "").replace(",", "."), "USD")
    .replaceAll(",", "_").replace(".", ",").replaceAll("_", ".")
}

function readPricingAmount(text: string, code: string): number | null {
  return code === "VND" ? parseAmount(text.replaceAll(".", "").replace(",", "."), "USD") : parseAmount(text, code)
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
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
      </div>
      <div className="flex gap-2">
        <CurrencySelect value={currency} onValueChange={onCurrencyChange} ariaLabel={`${label} currency`} />
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">{label}</span>
          <span className="pointer-events-none absolute left-2 text-sm text-muted-foreground">{symbol}</span>
          <input
            aria-label={label}
            autoFocus={autoFocus}
            inputMode="decimal"
            value={value}
            onChange={(e) => onValueChange(groupPricingAmount(e.target.value, currency))}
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
  taskCount = 1,
  onSave,
}: PricingCellProps) {
  const [open, setOpen] = useState(false)
  const [currency, setCurrency] = useState(clientCurrency)
  const [price, setPrice] = useState("")
  const [payCurrency, setPayCurrency] = useState(editorCurrency)
  const [pay, setPay] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [priceValue, setPriceValue] = useState(clientPrice ?? 0)
  const [payValue, setPayValue] = useState(editorAmount ?? 0)
  const [initial, setInitial] = useState({ clientCurrency, clientPrice: clientPrice ?? 0, editorCurrency, editorAmount: editorAmount ?? 0 })
  const fields: TaskPricingFields = {
    clientCurrency: currency !== initial.clientCurrency,
    clientPrice: priceValue !== initial.clientPrice,
    editorCurrency: payCurrency !== initial.editorCurrency,
    editorAmount: payValue !== initial.editorAmount,
  }
  const changed = Object.values(fields).some(Boolean)
  const bulk = taskCount > 1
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
                storedShare > 100 ? "bg-destructive/15 text-destructive" : "bg-primary/10 text-primary-ink"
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
  const draftPrice = priceValue
  const draftPay = payValue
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
    if (saving) return
    if (next) {
      setCurrency(clientCurrency)
      setPrice(displayAmount(clientPrice ?? 0, clientCurrency))
      setPayCurrency(editorCurrency)
      setPay(displayAmount(editorAmount ?? 0, editorCurrency))
      setError(null)
      setPriceValue(clientPrice ?? 0)
      setPayValue(editorAmount ?? 0)
      setInitial({ clientCurrency, clientPrice: clientPrice ?? 0, editorCurrency, editorAmount: editorAmount ?? 0 })
    }
    setOpen(next)
  }

  async function save() {
    if (saving) return
    if (!changed) return
    if (!Number.isFinite(draftPrice) || !Number.isFinite(draftPay)) {
      setError("Enter a valid amount with up to two decimal places.")
      return
    }
    if (
      !bulk &&
      currency === clientCurrency &&
      draftPrice === (clientPrice ?? 0) &&
      payCurrency === editorCurrency &&
      draftPay === (editorAmount ?? 0)
    ) {
      setOpen(false)
      return
    }
    setSaving(true)
    try {
      const failure = await onSave({
        clientCurrency: currency,
        clientPrice: draftPrice ?? 0,
        editorCurrency: payCurrency,
        editorAmount: draftPay ?? 0,
      }, fields)
      if (failure) {
        setError(failure)
        return
      }
      setOpen(false)
    } catch {
      setError("Couldn't finish saving. Reload the tasks to check their prices before trying again.")
    } finally {
      setSaving(false)
    }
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
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
          <p className="text-sm font-semibold">Pricing</p>
          {bulk && <p className="text-xs text-muted-foreground">Editing {taskCount} selected tasks. Only the fields you change will be saved. The preview shows this task.</p>}

          <MoneyField
            label="Client"
            autoFocus
            currency={currency}
            value={price}
            onCurrencyChange={(c) => {
              setPrice(displayAmount(priceValue, c))
              setCurrency(c)
            }}
            onValueChange={(t) => {
              setPriceValue(readPricingAmount(t, currency) ?? NaN)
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
              setPay(displayAmount(payValue, c))
              setPayCurrency(c)
            }}
            onValueChange={(t) => {
              setPayValue(readPricingAmount(t, payCurrency) ?? NaN)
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
            <Button type="submit" size="sm" disabled={saving || !changed}>
              {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              {bulk ? `Save ${taskCount} tasks` : "Save"}
            </Button>
          </div>
          </fieldset>
        </form>
      </PopoverContent>
    </Popover>
  )
}
