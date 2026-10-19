"use client"

import { useRef, useState, type ReactNode } from "react"
import { format } from "date-fns"
import { Check, Pencil } from "lucide-react"

import { billingCurrency } from "@/lib/currency"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

import { fieldIssue, useEditor } from "../editor-context"
import { COPY, FIELD_LABELS } from "../invoice-copy"
import {
  addDaysIso,
  dueDateOf,
  NET_DAYS,
  parseIsoDate,
  toIsoDate,
  type DuePreset,
  type InvoiceDoc,
} from "../invoice-model"
import { formatSheetAmount, formatSheetDate, percentLabel, SHEET_LABELS } from "../sheet-format"
import { FieldMessage, PaperButton, usePaper } from "./editable-text"

/**
 * The paper regions edited in a popover (UX-SPEC §6.2): issue date, due date, discount, tax. The popover's changes show
 * on the paper at once and become ONE history step when it closes.
 */

function usePopoverSession(label: string) {
  const { doc, actions } = useEditor()
  const [open, setOpen] = useState(false)
  const opened = useRef<InvoiceDoc | null>(null)
  function onOpenChange(next: boolean) {
    if (next) opened.current = doc
    else if (opened.current) {
      actions.recordSince(opened.current, label)
      opened.current = null
    }
    setOpen(next)
  }
  return { open, onOpenChange, close: () => onOpenChange(false) }
}

function PencilHint() {
  return (
    <Pencil
      aria-hidden
      data-editor-only
      className="size-3 shrink-0 text-[rgb(110,110,110)] opacity-0 transition-opacity group-hover/paper-button:opacity-100 group-focus-visible/paper-button:opacity-100"
    />
  )
}

function PopoverFooter({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-between gap-2 border-t border-border pt-2">{children}</div>
}

export function IssueDateField() {
  const { doc, actions, issues } = useEditor()
  const { mode } = usePaper()
  const session = usePopoverSession(COPY.hChange(FIELD_LABELS.issueDate))
  const printed = formatSheetDate(doc.issueDate)
  const issue = fieldIssue(issues, "issueDate")
  if (mode === "preview") return <span>{printed}</span>
  const selected = parseIsoDate(doc.issueDate) ?? undefined
  return (
    <span className="inline-flex flex-col items-end">
      <Popover open={session.open} onOpenChange={session.onOpenChange}>
        <PopoverTrigger
          render={<PaperButton field="issueDate" issue={issue} align="right" aria-label={COPY.aIssueDate(printed)} />}
        >
          <PencilHint />
          <span className="tabular-nums">{printed}</span>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto gap-2 p-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-sm font-medium">{COPY.issueDate}</p>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                actions.live((d) => ({ ...d, issueDate: toIsoDate(new Date()) }))
                session.close()
              }}
            >
              {COPY.today}
            </Button>
          </div>
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            onSelect={(date) => {
              if (!date) return
              actions.live((d) => ({ ...d, issueDate: toIsoDate(date) }))
              session.close()
            }}
          />
        </PopoverContent>
      </Popover>
      <FieldMessage field="issueDate" issue={issue} />
    </span>
  )
}

const PRESET_ORDER: DuePreset[] = ["receipt", "net7", "net15", "net30", "custom"]

function presetLabel(preset: DuePreset): string {
  if (preset === "receipt") return COPY.dueOnReceipt
  if (preset === "custom") return COPY.customDate
  return COPY.net(NET_DAYS[preset])
}

export function DueDateField() {
  const { doc, actions, issues } = useEditor()
  const { mode } = usePaper()
  const session = usePopoverSession(COPY.hChange(FIELD_LABELS.dueDate))
  const due = dueDateOf(doc)
  const printed = due ? formatSheetDate(due) : SHEET_LABELS.onReceipt
  const issue = fieldIssue(issues, "dueDate")
  if (mode === "preview") return <span>{printed}</span>
  const custom = parseIsoDate(doc.customDueDate) ?? undefined
  const issueDate = parseIsoDate(doc.issueDate) ?? undefined

  function pick(preset: DuePreset) {
    actions.live((d) => ({
      ...d,
      duePreset: preset,
      customDueDate: preset === "custom" ? d.customDueDate || (dueDateOf(d) ?? d.issueDate) : d.customDueDate,
    }))
    actions.rememberDuePreset(preset)
  }

  return (
    <span className="inline-flex flex-col items-end">
      <Popover open={session.open} onOpenChange={session.onOpenChange}>
        <PopoverTrigger
          render={<PaperButton field="dueDate" issue={issue} align="right" aria-label={COPY.aDueDate(printed)} />}
        >
          <PencilHint />
          <span className="tabular-nums">{printed}</span>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 gap-2 p-2">
          <p className="px-1 text-sm font-medium">{COPY.dueDate}</p>
          <div role="radiogroup" aria-label={COPY.dueDate} className="flex flex-col gap-0.5">
            {PRESET_ORDER.map((preset) => {
              const checked = doc.duePreset === preset
              const hint =
                preset === "receipt"
                  ? COPY.dueOnReceiptHelp
                  : preset === "custom"
                    ? doc.customDueDate
                      ? formatSheetDate(doc.customDueDate)
                      : ""
                    : formatSheetDate(addDaysIso(doc.issueDate, NET_DAYS[preset]))
              return (
                <button
                  key={preset}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => pick(preset)}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
                    checked && "bg-accent",
                  )}
                >
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Check className={cn("size-3.5", checked ? "opacity-100" : "opacity-0")} aria-hidden />
                    {presetLabel(preset)}
                  </span>
                  {hint && <span className="text-right text-xs text-muted-foreground tabular-nums">{hint}</span>}
                </button>
              )
            })}
          </div>
          {doc.duePreset === "custom" && (
            <Calendar
              mode="single"
              selected={custom}
              defaultMonth={custom ?? issueDate}
              disabled={issueDate ? [{ before: issueDate }] : undefined}
              onSelect={(date) => {
                if (date) actions.live((d) => ({ ...d, duePreset: "custom", customDueDate: format(date, "yyyy-MM-dd") }))
              }}
            />
          )}
          <PopoverFooter>
            <span />
            <Button size="sm" onClick={session.close}>
              {COPY.done}
            </Button>
          </PopoverFooter>
        </PopoverContent>
      </Popover>
      <FieldMessage field="dueDate" issue={issue} />
    </span>
  )
}

/**
 * One row of the totals block: the PDF's [empty | label | amount] table row on the sheet, a label / value pair on the
 * stacked (phone) layout.
 */
export function TotalsRowShell({
  label,
  value,
  row,
  bold = false,
  extra,
}: {
  label: ReactNode
  value: ReactNode
  row: string
  bold?: boolean
  /** Editor-only content beside the amount (the server check badge). */
  extra?: ReactNode
}) {
  const { layout } = usePaper()
  if (layout === "stacked") {
    return (
      <div data-row={row} className={cn("flex items-start justify-between gap-3", bold && "font-bold")}>
        <div className="min-w-0">{label}</div>
        <div className="relative shrink-0 text-right tabular-nums">
          {value}
          {extra}
        </div>
      </div>
    )
  }
  return (
    <tr data-row={row} className={bold ? "font-bold" : undefined}>
      <td />
      <td className="text-right align-top" style={{ paddingBottom: 4 }}>
        {label}
      </td>
      <td className="relative text-right align-top tabular-nums" style={{ paddingBottom: 4 }}>
        {value}
        {extra}
      </td>
    </tr>
  )
}

function sanitizeNumber(raw: string, decimals: number): string {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  if (decimals === 0) return whole.slice(0, 13)
  return rest.length > 0 ? `${whole.slice(0, 13)}.${rest.join("").slice(0, decimals)}` : whole.slice(0, 13)
}

// The picked option reads at a glance in both themes (the plain pressed tint is faint on a dark popover).
const PRESSED = "data-pressed:border-ring data-pressed:text-primary-ink data-pressed:font-semibold"

/** "Discount (10%)" / "Discount" with "-$110.00" — or the ghost "+ Add discount" row in Edit. */
export function DiscountRow() {
  const { doc, actions, issues, figures, currency, currencyCode, scale } = useEditor()
  const { mode } = usePaper()
  const session = usePopoverSession(COPY.hChange(FIELD_LABELS.discount))
  const issue = fieldIssue(issues, "discount")
  const [text, setText] = useState("")
  const has = figures.discountAmount > 0 || (doc.discountValue !== null && doc.discountValue > 0)
  const label =
    figures.discountPercent !== null && figures.discountPercent > 0
      ? `${SHEET_LABELS.discount} (${percentLabel(figures.discountPercent)})`
      : SHEET_LABELS.discount
  const value = `-${formatSheetAmount(currency, figures.discountAmount)}`
  const symbol = billingCurrency(currencyCode).symbol

  if (mode === "preview") {
    return figures.discountAmount > 0 ? <TotalsRowShell row="discount" label={label} value={value} /> : null
  }

  function onOpenChange(next: boolean) {
    if (next) setText(doc.discountValue !== null ? String(doc.discountValue) : "")
    session.onOpenChange(next)
  }

  function apply(discountMode: InvoiceDoc["discountMode"], raw: string) {
    const clean = sanitizeNumber(raw, discountMode === "percent" ? 2 : scale)
    setText(clean)
    const n = clean === "" ? null : Number(clean)
    actions.live((d) => ({ ...d, discountMode, discountValue: n }))
  }

  // The popover sits inside the label cell: its focus guards must not land in the <tbody>.
  return (
    <TotalsRowShell
      row="discount"
      value={has ? value : ""}
      label={
        <Popover open={session.open} onOpenChange={onOpenChange}>
          <span className="inline-flex flex-col items-end">
            <PopoverTrigger
              render={
                <PaperButton
                  field="discount"
                  issue={issue}
                  align="right"
                  aria-label={COPY.aDiscount(has ? `${label} ${value}` : COPY.addDiscount)}
                  className={cn(!has && "text-[rgb(110,110,110)]")}
                />
              }
            >
              <PencilHint />
              {has ? label : COPY.addDiscount}
            </PopoverTrigger>
            <FieldMessage field="discount" issue={issue} className="justify-end text-right" />
          </span>
          <PopoverContent align="end" className="w-72">
            <p className="text-sm font-medium">{COPY.discount}</p>
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[doc.discountMode]}
              onValueChange={(next: string[]) => {
                const picked = next[0] as InvoiceDoc["discountMode"] | undefined
                if (picked) apply(picked, text)
              }}
              aria-label={COPY.discount}
            >
              <ToggleGroupItem value="percent" className={PRESSED}>
                {COPY.percent}
              </ToggleGroupItem>
              <ToggleGroupItem value="amount" className={PRESSED}>
                {COPY.amount}
              </ToggleGroupItem>
            </ToggleGroup>
            <InputGroup className="h-9">
              {doc.discountMode === "amount" && <InputGroupAddon>{symbol}</InputGroupAddon>}
              <InputGroupInput
                autoFocus
                inputMode="decimal"
                aria-label={doc.discountMode === "percent" ? `${COPY.discount} (%)` : `${COPY.discount} (${COPY.amount})`}
                aria-invalid={issue?.severity === "error" ? true : undefined}
                value={text}
                placeholder="0"
                onChange={(event) => apply(doc.discountMode, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    session.close()
                  }
                }}
              />
              {doc.discountMode === "percent" && <InputGroupAddon align="inline-end">%</InputGroupAddon>}
            </InputGroup>
            <p className="text-xs text-muted-foreground">{COPY.discountHelp}</p>
            {issue && <p className="text-xs text-destructive">{issue.message}</p>}
            <PopoverFooter>
              <Button
                size="xs"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  actions.live((d) => ({ ...d, discountValue: null }))
                  session.close()
                }}
              >
                {COPY.removeDiscount}
              </Button>
              <Button size="sm" onClick={session.close}>
                {COPY.done}
              </Button>
            </PopoverFooter>
          </PopoverContent>
        </Popover>
      }
    />
  )
}

/** "Tax (8%)" with "$79.20" — or the ghost "+ Add tax" row in Edit. */
export function TaxRow() {
  const { doc, actions, issues, figures, currency } = useEditor()
  const { mode } = usePaper()
  const session = usePopoverSession(COPY.hChange(FIELD_LABELS.tax))
  const issue = fieldIssue(issues, "tax")
  const [text, setText] = useState("")
  const percent = figures.taxPercent || doc.taxPercent || 0
  const has = percent > 0
  const label = `${SHEET_LABELS.tax} (${percentLabel(percent)})`
  const value = formatSheetAmount(currency, figures.taxAmount)

  if (mode === "preview") {
    return figures.taxAmount > 0 ? <TotalsRowShell row="tax" label={label} value={value} /> : null
  }

  function onOpenChange(next: boolean) {
    if (next) setText(doc.taxPercent !== null ? String(doc.taxPercent) : "")
    session.onOpenChange(next)
  }

  return (
    <TotalsRowShell
      row="tax"
      value={has ? value : ""}
      label={
        <Popover open={session.open} onOpenChange={onOpenChange}>
          <span className="inline-flex flex-col items-end">
            <PopoverTrigger
              render={
                <PaperButton
                  field="tax"
                  issue={issue}
                  align="right"
                  aria-label={COPY.aTax(has ? `${label} ${value}` : COPY.addTax)}
                  className={cn(!has && "text-[rgb(110,110,110)]")}
                />
              }
            >
              <PencilHint />
              {has ? label : COPY.addTax}
            </PopoverTrigger>
            <FieldMessage field="tax" issue={issue} className="justify-end text-right" />
          </span>
          <PopoverContent align="end" className="w-64">
            <p className="text-sm font-medium">{COPY.tax}</p>
            <InputGroup className="h-9">
              <InputGroupInput
                autoFocus
                inputMode="decimal"
                aria-label={`${COPY.tax} (%)`}
                aria-invalid={issue?.severity === "error" ? true : undefined}
                value={text}
                placeholder="0"
                onChange={(event) => {
                  const clean = sanitizeNumber(event.target.value, 2)
                  setText(clean)
                  actions.live((d) => ({ ...d, taxPercent: clean === "" ? null : Number(clean) }))
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    session.close()
                  }
                }}
              />
              <InputGroupAddon align="inline-end">%</InputGroupAddon>
            </InputGroup>
            <p className="text-xs text-muted-foreground">{COPY.taxHelp}</p>
            {issue && <p className="text-xs text-destructive">{issue.message}</p>}
            <PopoverFooter>
              <Button
                size="xs"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  actions.live((d) => ({ ...d, taxPercent: null }))
                  session.close()
                }}
              >
                {COPY.removeTax}
              </Button>
              <Button size="sm" onClick={session.close}>
                {COPY.done}
              </Button>
            </PopoverFooter>
          </PopoverContent>
        </Popover>
      }
    />
  )
}
