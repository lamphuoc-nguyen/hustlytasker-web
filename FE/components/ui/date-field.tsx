"use client"

import { useState } from "react"
import { format, isValid, parse } from "date-fns"
import { CalendarIcon, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const ISO = "yyyy-MM-dd"

function parseIso(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const date = parse(value, ISO, new Date())
  return isValid(date) ? date : undefined
}

/**
 * The one date field: shows dd/mm/yyyy in every browser (a native `type="date"` follows the browser's locale, so
 * the same app showed mm/dd/yyyy beside this picker's dd/mm/yyyy). Works in the same "yyyy-MM-dd" string, or "" for
 * no date, that a native input's `value` used, so swapping one in keeps the surrounding state as it was.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  disabled,
  clearable = false,
  id,
  className,
  placeholder = "dd/mm/yyyy",
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (value: string) => void
  /** "yyyy-MM-dd" — days before it can't be picked (an earlier saved value still shows as selected). */
  min?: string
  /** "yyyy-MM-dd" — days after it can't be picked. */
  max?: string
  disabled?: boolean
  /** Adds an × that empties the field — for optional dates and filters. */
  clearable?: boolean
  id?: string
  className?: string
  placeholder?: string
  "aria-label"?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = parseIso(value)
  const minDate = parseIso(min)
  const maxDate = parseIso(max)
  const disabledDays = [
    ...(minDate ? [{ before: minDate }] : []),
    ...(maxDate ? [{ after: maxDate }] : []),
  ]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className={cn("relative w-full", className)}>
        <PopoverTrigger
          render={
            <button
              type="button"
              disabled={disabled}
              id={id}
              aria-label={ariaLabel}
              data-empty={!selected}
              className={cn(
                "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm font-normal text-foreground outline-none",
                "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                "data-[empty=true]:text-muted-foreground",
                clearable && selected && "pr-9"
              )}
            />
          }
        >
          <span className="truncate tabular-nums">{selected ? format(selected, "dd/MM/yyyy") : placeholder}</span>
          {!(clearable && selected) && <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />}
        </PopoverTrigger>
        {clearable && selected && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={() => onChange("")}
            className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected ?? minDate}
          disabled={disabledDays}
          onSelect={(date) => {
            onChange(date ? format(date, ISO) : "")
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
