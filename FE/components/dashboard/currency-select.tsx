"use client"

import { BILLING_CURRENCIES, BILLING_CURRENCY_GROUPS } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

// No flag emoji: Windows renders them as two letters ("US"). The currency's own symbol says it instead.
const CURRENCY_ITEMS = BILLING_CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol} ${c.code}` }))

/** The billing-currency picker — dong, the dollars, the rest — shared by task Pricing and payroll's payout currency. */
export function CurrencySelect({
  value,
  onValueChange,
  ariaLabel,
  ariaDescribedBy,
  disabled,
  className,
}: {
  value: string
  onValueChange: (code: string) => void
  ariaLabel: string
  /** Id(s) of what describes the picker — e.g. the help tip after its label (`HelpTip descriptionId`). */
  ariaDescribedBy?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <Select items={CURRENCY_ITEMS} value={value} onValueChange={(v) => v && onValueChange(v)} disabled={disabled}>
      <SelectTrigger
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        className={cn("h-8 w-[6.5rem] shrink-0 text-sm", className)}
      >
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
  )
}
