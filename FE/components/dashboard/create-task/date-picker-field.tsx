"use client"

import { format, parse } from "date-fns"
import { CalendarIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { inputClassName } from "@/components/dashboard/create-task/field"

/** Deadline field backed by `CreateTaskFormData.deadline`, a "yyyy-MM-dd" string or "". */
export default function DatePickerField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const selected = value ? parse(value, "yyyy-MM-dd", new Date()) : undefined

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-empty={!selected}
            className={cn(
              inputClassName,
              "flex items-center justify-between text-left font-normal data-[empty=true]:text-muted-foreground"
            )}
          />
        }
      >
        {selected ? format(selected, "dd/MM/yyyy") : "dd/mm/yyyy"}
        <CalendarIcon className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => onChange(date ? format(date, "yyyy-MM-dd") : "")}
        />
      </PopoverContent>
    </Popover>
  )
}
