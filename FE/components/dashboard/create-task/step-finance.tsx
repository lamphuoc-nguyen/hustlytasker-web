"use client"

import { Field } from "@/components/dashboard/create-task/field"
import { DEFAULT_USD_TO_VND_RATE } from "@/lib/constants/task"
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
  const revenueVnd = jobPriceUsd * DEFAULT_USD_TO_VND_RATE - editorRewardVnd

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

      <Field label={`Revenue (1 USD = ${rateFormatter.format(DEFAULT_USD_TO_VND_RATE)} VND)`}>
        <div className="flex h-11 items-center rounded-lg bg-foreground px-3 text-sm font-semibold text-background">
          ₫ {vndFormatter.format(revenueVnd)}
        </div>
      </Field>
    </div>
  )
}
