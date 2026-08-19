"use client"

import { Field } from "@/components/dashboard/create-task/field"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepVideoProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
}

export default function StepVideo({ form, onChange }: StepVideoProps) {
  return (
    <Field label="Name and clone video">
      <textarea
        value={form.videoNames}
        onChange={(e) => onChange({ videoNames: e.target.value })}
        placeholder={"Enter video names to edit. One video per line...\nEx.\nIntro Video\nReview Video 1"}
        rows={8}
        className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </Field>
  )
}
