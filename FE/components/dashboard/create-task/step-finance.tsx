"use client"

import { PricingFields } from "@/components/dashboard/create-task/pricing-fields"
import { wizardPricing } from "@/components/dashboard/create-task/pricing-values"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepFinanceProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
}

/** Step 3: the same Pricing block as "Create several tasks" — each amount in its own currency. */
export default function StepFinance({ form, onChange }: StepFinanceProps) {
  return (
    <div className="flex flex-col gap-4">
      <PricingFields
        value={wizardPricing(form)}
        onChange={(next) =>
          onChange({
            clientCurrency: next.clientCurrency,
            jobPriceUsd: next.clientPriceText,
            editorCurrency: next.editorCurrency,
            editorRewardVnd: next.editorPayText,
          })
        }
      />
    </div>
  )
}
