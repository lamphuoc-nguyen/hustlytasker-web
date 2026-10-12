"use client"

import { format, startOfToday } from "date-fns"

import { DateField } from "@/components/ui/date-field"

/**
 * Deadline field backed by `CreateTaskFormData.deadline`, a "yyyy-MM-dd" string or "".
 * Days before today can't be picked; an already-past saved value still shows as selected.
 */
export default function DatePickerField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  // h-10 matches the other create-task fields (inputClassName).
  return <DateField value={value} onChange={onChange} min={format(startOfToday(), "yyyy-MM-dd")} className="[&>button]:h-10" />
}
