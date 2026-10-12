"use client"

import { Field } from "@/components/dashboard/create-task/field"
import { useExchangeRates, vndPerUnit } from "@/lib/hooks/use-exchange-rates"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepFinanceProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
}

const vndFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })
const rateFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

export default function StepFinance({ form, onChange }: StepFinanceProps) {
  const jobPriceUsd = Number(form.jobPriceUsd) || 0
  const editorRewardVnd = Number(form.editorRewardVnd) || 0
  // Today's rate from the server — the same one the task is saved with (no rate is sent from here any more).
  const usdRate = vndPerUnit(useExchangeRates(), "USD")
  const revenueVnd = jobPriceUsd * (usdRate ?? 0) - editorRewardVnd

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Job Price (USD)">
          <div className="flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <span className="text-sm text-muted-foreground">$</span>
            <input
              type="number"
              min={0}
              value={form.jobPriceUsd}
              onChange={(e) => onChange({ jobPriceUsd: e.target.value })}
              placeholder="0"
              className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        </Field>

        <Field label="Editor reward (VND)">
          <div className="flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <span className="text-sm text-muted-foreground">₫</span>
            <input
              type="number"
              min={0}
              value={form.editorRewardVnd}
              onChange={(e) => onChange({ editorRewardVnd: e.target.value })}
              placeholder="0"
              className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        </Field>
      </div>

      <Field label={usdRate ? `Revenue (1 USD = ${rateFormatter.format(usdRate)} VND, today's rate)` : "Revenue (loading today's rate…)"}>
        <div className="flex h-11 items-center rounded-lg bg-foreground px-3 text-sm font-semibold text-background">
          ₫ {vndFormatter.format(revenueVnd)}
        </div>
      </Field>
    </div>
  )
}
