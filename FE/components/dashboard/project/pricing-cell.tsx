"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatVnd } from "@/lib/format-money"
import { BILLING_CURRENCIES, billingCurrency, formatClientPrice } from "@/lib/currency"
import { useExchangeRates, vndPerUnit } from "@/lib/hooks/use-exchange-rates"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export interface TaskPricing {
  /** The currency the client is billed in (lib/currency). */
  clientCurrency: string
  /** What the client pays, in that currency — agency revenue, admin-only. */
  clientPrice: number
  /** What the editor is paid (VND) — their wage, counted on the payroll. */
  editorVND: number
}

interface PricingCellProps {
  /** Null for a non-admin: the client's price is the agency's revenue (HustlyTasker's rule). */
  clientPrice: number | null
  clientCurrency: string
  /** The same price in US dollars, and the VND per dollar it was converted at — what the stored profit uses. */
  clientUSD: number | null
  usdRate: number | null
  /** Null unless the caller is an admin or the task's own editor. */
  editorVND: number | null
  /** Workspace ADMIN+ edit; everyone else reads what they're allowed to see. */
  canEdit: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (pricing: TaskPricing) => Promise<string | null>
}

/** Client price: blank is 0; cents allowed ("12.50"), thousands commas ignored. */
function parsePrice(raw: string): number | null {
  const cleaned = raw.replace(/[\s,]/g, "")
  if (cleaned === "") return 0
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  return Number(cleaned)
}

/** Dong: blank is 0; whole numbers only, with "." / "," / spaces as thousands separators ("2.500.000"). */
function parseVnd(raw: string): number | null {
  const cleaned = raw.replace(/[\s,.đ]/g, "")
  if (cleaned === "") return 0
  if (!/^\d+$/.test(cleaned)) return null
  return Number(cleaned)
}

/** "1250000" → "1.250.000" while typing: digits only, dots every three (how VND is written). */
function groupVnd(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 15)
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
}

/** "1250.5" → "1,250.5" while typing: commas every three in the whole part, at most two decimals after one dot. */
function groupPrice(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  const intPart = whole.replace(/^0+(?=\d)/, "").slice(0, 12).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return rest.length > 0 ? `${intPart || "0"}.${rest.join("").slice(0, 2)}` : intPart
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null)
const RATE = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

// No flag emoji: Windows renders them as two letters ("US"). The currency's own symbol says it instead.
const CURRENCY_ITEMS = BILLING_CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }))
const CURRENCY_GROUPS = ["Dollars", "Other currencies"] as const

/**
 * The task list's Pricing column, after HustlyTasker's finance card: what the client pays — in their own currency —
 * and what the editor earns, with the editor's share of the price. An admin clicks the cell to change them; the server
 * converts the price at its live rate, recomputes the profit, and refuses money changes once payroll is closed.
 */
export default function PricingCell({
  clientPrice,
  clientCurrency,
  clientUSD,
  usdRate,
  editorVND,
  canEdit,
  onSave,
}: PricingCellProps) {
  const [open, setOpen] = useState(false)
  const [currency, setCurrency] = useState(clientCurrency)
  const [price, setPrice] = useState("")
  const [editor, setEditor] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rates = useExchangeRates(open)

  // What the client pays in VND as stored (the rate it was converted at), and the editor's share of it.
  const storedRevenueVnd = clientUSD != null && usdRate != null ? clientUSD * usdRate : null
  const storedShare = storedRevenueVnd != null && editorVND != null ? percent(editorVND, storedRevenueVnd) : null
  const hasPrice = clientPrice != null && clientPrice > 0
  const hasEditor = editorVND != null && editorVND > 0

  const summary = (
    <span className="flex min-w-0 flex-col items-start leading-tight">
      {clientPrice != null && (
        <span className={cn("truncate text-sm font-medium tabular-nums", !hasPrice && "text-muted-foreground")}>
          {hasPrice ? formatClientPrice(clientPrice, clientCurrency) : `${billingCurrency(clientCurrency).symbol} —`}
        </span>
      )}
      {editorVND != null ? (
        <span className="flex items-center gap-1 truncate text-xs tabular-nums text-muted-foreground">
          {hasEditor ? formatVnd(editorVND) : "— đ"}
          {hasPrice && hasEditor && storedShare != null && (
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

  // ---- the edit popover ----
  const draftPrice = parsePrice(price)
  const draftEditor = parseVnd(editor)
  // An unchanged quote keeps the rate it was converted at (the server's rule); a new one converts at today's rate.
  const sameQuote = currency === clientCurrency && draftPrice != null && draftPrice === (clientPrice ?? 0)
  const liveRate = vndPerUnit(rates, currency)
  const usdLive = vndPerUnit(rates, "USD")
  // The server's own arithmetic, so the preview is the figure that gets saved: the price → US dollars rounded to cents,
  // then × the dollar rate.
  const draftRevenueVnd =
    draftPrice == null
      ? null
      : sameQuote && storedRevenueVnd != null
        ? storedRevenueVnd
        : liveRate != null && usdLive != null
          ? (currency === "USD" ? draftPrice : Math.round((draftPrice * liveRate * 100) / usdLive) / 100) * usdLive
          : null
  const draftProfit = draftRevenueVnd != null && draftEditor != null ? draftRevenueVnd - draftEditor : null
  const share = draftRevenueVnd != null && draftEditor != null ? percent(draftEditor, draftRevenueVnd) : null
  const overBudget = draftProfit != null && draftProfit < 0

  function openWith(next: boolean) {
    if (next) {
      setCurrency(clientCurrency)
      setPrice(clientPrice ? groupPrice(String(clientPrice)) : "")
      setEditor(editorVND ? groupVnd(String(editorVND)) : "")
      setError(null)
    }
    setOpen(next)
  }

  async function save() {
    if (saving) return
    if (draftPrice === null || draftEditor === null) {
      setError("Numbers only — the price may have cents, dong is a whole amount.")
      return
    }
    if (currency === clientCurrency && draftPrice === (clientPrice ?? 0) && draftEditor === (editorVND ?? 0)) {
      setOpen(false)
      return
    }
    setSaving(true)
    const failure = await onSave({ clientCurrency: currency, clientPrice: draftPrice, editorVND: draftEditor })
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setOpen(false)
  }

  const symbol = billingCurrency(currency).symbol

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
        {hasPrice || hasEditor ? summary : <span className="text-xs text-muted-foreground">Set price</span>}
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

          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Client</span>
            <div className="flex gap-2">
              <Select items={CURRENCY_ITEMS} value={currency} onValueChange={(v) => v && setCurrency(v)}>
                <SelectTrigger aria-label="Client currency" className="h-8 w-[6.5rem] shrink-0 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCY_GROUPS.map((group) => (
                    <SelectGroup key={group}>
                      <div className="px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground">{group}</div>
                      {BILLING_CURRENCIES.filter((c) => c.group === group).map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          <span className="w-8 text-muted-foreground" aria-hidden="true">
                            {c.symbol}
                          </span>
                          <span className="font-medium">{c.code}</span>
                          <span className="text-muted-foreground">{c.name}</span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <label className="relative flex min-w-0 flex-1 items-center">
                <span className="sr-only">Client price</span>
                <span className="pointer-events-none absolute left-2 text-sm text-muted-foreground">{symbol}</span>
                <input
                  autoFocus
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => {
                    setPrice(groupPrice(e.target.value))
                    if (error) setError(null)
                  }}
                  placeholder="0"
                  style={{ paddingLeft: `${symbol.length * 0.55 + 0.75}rem` }}
                  className="h-8 w-full rounded-md border bg-background pr-2 text-sm tabular-nums outline-none focus-visible:border-ring"
                />
              </label>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Editor (VND)</span>
            <input
              inputMode="numeric"
              value={editor}
              onChange={(e) => {
                setEditor(groupVnd(e.target.value))
                if (error) setError(null)
              }}
              placeholder="0"
              className="h-8 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:border-ring"
            />
          </label>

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

          <p className="text-[11px] text-muted-foreground">
            {sameQuote && usdRate
              ? `Kept at the rate it was set: 1 USD = ${RATE.format(usdRate)} đ`
              : liveRate != null
                ? `1 ${currency} = ${RATE.format(liveRate)} đ${
                    currency !== "USD" && usdLive ? ` · 1 USD = ${RATE.format(usdLive)} đ` : ""
                  } · ${rates?.live ? "live rate" : "fallback rate"}`
                : "Loading today's rate…"}
          </p>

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
