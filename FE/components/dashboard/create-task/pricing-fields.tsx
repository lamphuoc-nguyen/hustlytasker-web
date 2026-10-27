"use client"

import { Minus, TrendingDown, TrendingUp } from "lucide-react"

import { billingCurrency, formatVnd } from "@/lib/currency"
import { useExchangeRates } from "@/lib/hooks/use-exchange-rates"
import { displayAmount, groupPricingAmount, payVnd, quoteVnd, rateParts, readPricingAmount } from "@/lib/pricing-amount"
import { cn } from "@/lib/utils"
import { CurrencySelect } from "@/components/dashboard/currency-select"
import { Field } from "@/components/dashboard/create-task/field"
import type { PricingValue } from "@/components/dashboard/create-task/pricing-values"

/** One amount in its currency: the billing-currency picker and the field, grouped as that currency is written. */
function AmountField({
  label,
  currency,
  text,
  hint,
  onCurrencyChange,
  onTextChange,
}: {
  label: string
  currency: string
  text: string
  hint: string | null
  onCurrencyChange: (code: string) => void
  onTextChange: (text: string) => void
}) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <CurrencySelect
          value={currency}
          onValueChange={onCurrencyChange}
          ariaLabel={`${label} currency`}
          className="h-10 rounded-lg font-normal text-foreground"
        />
        <div className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <span className="shrink-0 text-sm text-muted-foreground" aria-hidden="true">
            {billingCurrency(currency).symbol}
          </span>
          <input
            aria-label={label}
            inputMode="decimal"
            value={text}
            onChange={(e) => onTextChange(groupPricingAmount(e.target.value, currency))}
            placeholder="0"
            className="w-full min-w-0 bg-transparent text-sm text-foreground tabular-nums outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>
      {hint && <span className="text-xs text-muted-foreground tabular-nums">{hint}</span>}
    </Field>
  )
}

/**
 * The create forms' Pricing ("Create several tasks", the wizard's Finance step): the client price and the editor pay,
 * each in any billing currency (dong included) the way the task's Pricing cell takes them, with what they come to in
 * dong at today's rates. Picking another currency keeps the number and doesn't convert it, as in the cell; the server
 * converts at its own current rate when the tasks are created, so this preview is what gets saved.
 */
export function PricingFields({ value, onChange }: { value: PricingValue; onChange: (next: PricingValue) => void }) {
  const rates = useExchangeRates()
  const { clientCurrency, clientPriceText, editorCurrency, editorPayText } = value
  const clientPrice = readPricingAmount(clientPriceText, clientCurrency)
  const editorAmount = readPricingAmount(editorPayText, editorCurrency)
  // What the client pays (gross) and what the editor earns, in dong — null while unreadable or a rate is loading.
  const revenueVnd = clientPrice != null ? quoteVnd(clientPrice, clientCurrency, rates) : null
  const payInVnd = editorAmount != null ? payVnd(editorAmount, editorCurrency, rates) : null
  const bothPriced = revenueVnd != null && payInVnd != null && revenueVnd > 0 && payInVnd > 0
  const share = bothPriced ? (payInVnd / revenueVnd) * 100 : null
  // Same warning as the Pricing popover on a task: the editor would be paid more than the client pays.
  const overpaid = bothPriced && payInVnd > revenueVnd
  const rateLine = rateParts(rates, [clientCurrency, editorCurrency, "USD"])

  const hint = (code: string, amount: number | null, vnd: number | null) =>
    code !== "VND" && amount != null && amount > 0 && vnd != null ? `≈ ${formatVnd(vnd)}` : null

  return (
    <>
      <AmountField
        label="Client price"
        currency={clientCurrency}
        text={clientPriceText}
        hint={hint(clientCurrency, clientPrice, revenueVnd)}
        onCurrencyChange={(code) =>
          onChange({
            ...value,
            clientCurrency: code,
            clientPriceText: displayAmount(readPricingAmount(clientPriceText, clientCurrency) ?? NaN, code),
          })
        }
        onTextChange={(text) => onChange({ ...value, clientPriceText: text })}
      />
      <AmountField
        label="Editor pay"
        currency={editorCurrency}
        text={editorPayText}
        hint={hint(editorCurrency, editorAmount, payInVnd)}
        onCurrencyChange={(code) =>
          onChange({
            ...value,
            editorCurrency: code,
            editorPayText: displayAmount(readPricingAmount(editorPayText, editorCurrency) ?? NaN, code),
          })
        }
        onTextChange={(text) => onChange({ ...value, editorPayText: text })}
      />

      <dl className="mt-auto flex flex-col gap-2 rounded-lg bg-muted px-3.5 py-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">Exchange rate</dt>
          <dd className="text-right text-foreground tabular-nums">{rateLine ? rateLine.join(" · ") : "Loading…"}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Revenue</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {clientPrice == null ? "—" : revenueVnd != null ? formatVnd(revenueVnd) : "Loading…"}
          </dd>
        </div>
        {share !== null && <EditorShareRow share={share} />}
      </dl>
      {overpaid && <p className="text-xs text-destructive">The editor is paid more than the client pays for this task.</p>}
    </>
  )
}

/** HustlyTasker's "editor share": the pay against the job's revenue — healthy above 50%, low under 30%. */
function EditorShareRow({ share }: { share: number }) {
  const tone = share > 50 ? "good" : share < 30 ? "low" : "mid"
  const Icon = tone === "good" ? TrendingUp : tone === "low" ? TrendingDown : Minus
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-t border-border pt-2 font-semibold",
        tone === "good" && "text-primary-ink",
        tone === "mid" && "text-amber-700 dark:text-amber-400",
        tone === "low" && "text-destructive",
      )}
    >
      <dt className="flex items-center gap-1.5">
        <Icon className="size-3.5" />
        Editor share
      </dt>
      <dd className="tabular-nums">{share.toFixed(1)}%</dd>
    </div>
  )
}
