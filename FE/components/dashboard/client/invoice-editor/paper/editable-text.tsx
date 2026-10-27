"use client"

import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { AlertCircle, TriangleAlert } from "lucide-react"

import { billingCurrency, groupAmount, parseAmount } from "@/lib/currency"
import { cn } from "@/lib/utils"

import { useEditorIfAny } from "../editor-context"
import { COPY } from "../invoice-copy"
import { cleanMultiLine, cleanSingleLine } from "../invoice-request"
import type { FieldIssue } from "../invoice-validation"
import { sheetLines } from "../sheet-format"

/**
 * The paper's editable regions (UX-SPEC §6): real inputs and textareas styled to read as printed text — no border at
 * rest, a dashed outline on hover, a #3f6212 ring on focus (any focus, so the field taking the typing always shows),
 * red for an error and amber for a warning. Nothing here is contenteditable: values are plain text end to end.
 */

export type PaperMode = "edit" | "preview"
export type PaperLayout = "sheet" | "stacked"

export const PaperContext = createContext<{ mode: PaperMode; layout: PaperLayout }>({ mode: "edit", layout: "sheet" })

export function usePaper() {
  return useContext(PaperContext)
}

/** The field look on the white paper. */
// The font is inherited through the base layer (Tailwind's preflight gives inputs `font: inherit`), so a size or weight
// passed in `className` (the title's 22 pt, a bold name) still wins: an arbitrary `[font:inherit]` here would beat them.
export const paperFieldClass = cn(
  "block w-full min-w-0 resize-none appearance-none rounded-[4px] border-0 bg-transparent p-0 text-inherit",
  "outline-none outline-offset-2",
  "transition-[background-color,outline-color,box-shadow] duration-[120ms] motion-reduce:transition-none",
  "placeholder:text-[rgb(110,110,110)] placeholder:opacity-100",
  "hover:bg-[#f7f7f3] hover:outline-1 hover:outline-dashed hover:outline-[rgb(201,201,192)]",
  "data-[issue=error]:bg-[#fef2f2] data-[issue=error]:outline-1 data-[issue=error]:outline-solid data-[issue=error]:outline-[#b91c1c]",
  "data-[issue=warning]:bg-[#fffbeb] data-[issue=warning]:outline-1 data-[issue=warning]:outline-solid data-[issue=warning]:outline-[#d97706]",
  "focus:bg-white focus:outline-2 focus:outline-solid focus:outline-[#3f6212] focus:shadow-[0_0_0_3px_rgb(63_98_18/0.3)]",
  "data-[empty=true]:not-focus:not-hover:border-b data-[empty=true]:not-focus:not-hover:border-dashed data-[empty=true]:not-focus:not-hover:border-[rgb(200,200,195)]",
  "disabled:cursor-default",
)

/** Field id → a DOM id for its message. */
export function messageId(field: string): string {
  return `inv-msg-${field.replace(/[^A-Za-z0-9_-]/g, "-")}`
}

/** The editor-only message under a field (error or warning), linked by aria-describedby. */
export function FieldMessage({ field, issue, className }: { field: string; issue?: FieldIssue; className?: string }) {
  const { mode } = usePaper()
  if (!issue || mode !== "edit") return null
  const Icon = issue.severity === "error" ? AlertCircle : TriangleAlert
  return (
    <p
      id={messageId(field)}
      data-editor-only
      className={cn(
        "mt-0.5 flex items-start gap-1 text-left text-[12px] leading-snug font-normal normal-case",
        issue.severity === "error" ? "text-[#b91c1c]" : "text-amber-800",
        className,
      )}
    >
      <Icon className="mt-[2px] size-3 shrink-0" aria-hidden />
      <span>{issue.message}</span>
    </p>
  )
}

function useAutoHeight(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const supported = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content")
    if (supported) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [ref, value])
}

export interface EditableTextProps {
  field: string
  value: string
  onCommit: (value: string) => void
  /** Accessible name (UX-SPEC §19 "Accessible names"). */
  label: string
  maxLength: number
  multiline?: boolean
  /** Shown at rest when empty (Edit only): "+ Add your address". */
  placeholder?: string
  /** The placeholder while focused. */
  focusPlaceholder?: string
  /** What prints when the field is blank ("INVOICE", the client's name): shown as the value, kept blank when unchanged. */
  defaultText?: string
  align?: "left" | "right" | "center"
  className?: string
  /** How the value prints (the due label is upper-cased). */
  printAs?: (text: string) => string
  /** Multi-line Enter: "newline" (notes) or "commit" (a line description — Shift+Enter breaks the line). */
  enter?: "newline" | "commit"
  /** After Enter committed (the next line's description). */
  onEnter?: () => void
  /** The field lost focus (after its value committed). */
  onLeave?: () => void
  /** How a multi-line value previews: the PDF's blank-lines-dropped rule, or kept as typed (descriptions). */
  previewAs?: "lines" | "pre"
  issue?: FieldIssue
  disabled?: boolean
  inputMode?: ComponentProps<"input">["inputMode"]
  type?: "text" | "email" | "url"
  /** Extra classes on the preview text. */
  previewClassName?: string
  /** Rendered after the input on the same line (e.g. a pencil hint). */
  children?: ReactNode
}

/**
 * A text region of the paper. The value commits on blur and on Enter (single-line); Esc puts back what the field held
 * when it took focus (a second Esc leaves the field — the editor handles that). Text is cleaned like the server cleans
 * it (control characters dropped, ends trimmed) when it commits.
 */
export function EditableText({
  field,
  value,
  onCommit,
  label,
  maxLength,
  multiline = false,
  placeholder,
  focusPlaceholder,
  defaultText,
  align = "left",
  className,
  printAs,
  enter = "newline",
  onEnter,
  onLeave,
  previewAs = "lines",
  issue,
  disabled,
  inputMode,
  type = "text",
  previewClassName,
  children,
}: EditableTextProps) {
  const { mode } = usePaper()
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState("")
  const initial = useRef("")
  const textarea = useRef<HTMLTextAreaElement>(null)
  const counterId = useId()

  const atRest = value || defaultText || ""
  const shown = focused ? draft : printAs && !focused ? printAs(atRest) : atRest
  useAutoHeight(textarea, shown)

  if (mode === "preview") {
    const printed = printAs ? printAs(atRest) : atRest
    if (!printed) return null
    if (multiline && previewAs === "lines") {
      const lines = sheetLines(printed)
      if (lines.length === 0) return null
      return (
        <div className={cn(className, previewClassName)} style={{ textAlign: align }}>
          {lines.map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )
    }
    return (
      <div
        className={cn(className, previewClassName, multiline && "whitespace-pre-wrap", "[overflow-wrap:anywhere]")}
        style={{ textAlign: align }}
      >
        {printed}
      </div>
    )
  }

  function commit() {
    const cleaned = multiline ? cleanMultiLine(draft) : cleanSingleLine(draft)
    const next = defaultText !== undefined && cleaned === defaultText ? "" : cleaned
    if (next !== value) onCommit(next)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === "Escape") {
      if (draft !== initial.current) {
        // Layer 1: undo the typing and keep focus. The editor's Esc handling sees `defaultPrevented` and stops there.
        event.preventDefault()
        setDraft(initial.current)
      }
      return
    }
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!multiline || (enter === "commit" && !event.shiftKey)) {
        event.preventDefault()
        commit()
        initial.current = multiline ? cleanMultiLine(draft) : cleanSingleLine(draft)
        setDraft(initial.current)
        onEnter?.()
      }
    }
  }

  const shared = {
    "data-field": field,
    "data-editable": "true",
    "data-issue": issue?.severity,
    "data-empty": !focused && !atRest ? "true" : undefined,
    "aria-label": label,
    "aria-invalid": issue?.severity === "error" ? true : undefined,
    "aria-describedby": cn(issue && messageId(field), focused && draft.length >= maxLength * 0.9 && counterId) || undefined,
    maxLength,
    disabled,
    placeholder: focused ? (focusPlaceholder ?? placeholder ?? defaultText) : placeholder,
    value: shown,
    spellCheck: multiline,
    autoComplete: "off",
    onFocus: () => {
      setFocused(true)
      setDraft(atRest)
      initial.current = atRest
    },
    onBlur: () => {
      setFocused(false)
      commit()
      onLeave?.()
    },
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value),
    onKeyDown,
    style: { textAlign: align },
  } as const
  const fieldClass = cn(paperFieldClass, className)

  return (
    <div className="relative min-w-0">
      {multiline ? (
        <textarea
          ref={textarea}
          rows={1}
          {...shared}
          className={cn(fieldClass, "[field-sizing:content] overflow-hidden")}
        />
      ) : (
        <input
          type={type}
          inputMode={inputMode}
          {...shared}
          className={fieldClass}
          size={Math.max(4, (shown || placeholder || "").length + 1)}
        />
      )}
      {children}
      {focused && draft.length >= maxLength * 0.9 && (
        <p id={counterId} data-editor-only className="mt-0.5 text-right text-[11px] text-[rgb(110,110,110)] tabular-nums">
          {draft.length.toLocaleString("en-US")} / {maxLength.toLocaleString("en-US")}
        </p>
      )}
      <FieldMessage field={field} issue={issue} />
    </div>
  )
}

export interface EditableNumberProps {
  field: string
  value: number | null
  onCommit: (value: number | null) => void
  label: string
  kind: "integer" | "money" | "percent"
  /** For money: the billing currency typed in (VND = whole numbers, dots every three). */
  currencyCode?: string
  /** The printed text at rest. */
  display: string
  align?: "left" | "right" | "center"
  className?: string
  issue?: FieldIssue
  /** integer: the ArrowUp / ArrowDown range. */
  min?: number
  max?: number
  disabled?: boolean
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
}

function sanitizePercent(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  return rest.length > 0 ? `${whole.slice(0, 3)}.${rest.join("").slice(0, 2)}` : whole.slice(0, 3)
}

/** The longest text a number cell keeps while it is being judged (a malformed draft is kept, not rewritten). */
const MAX_NUMBER_TEXT = 24

/**
 * QA S5 (BUG-S5-024) — is `text` a number for this field, read exactly as written? Blank is (it means 0 / "none").
 *
 * <p>This is the line the cells used to cross silently: they deleted whatever did not fit the shape they wanted and
 * computed on what was left, so QTY `1.5` became **15** (a tenfold quantity), QTY `-1` became 1, RATE `-5` became 5,
 * RATE `1e9` became 19, RATE `abc` became 0, and a dong rate `1500000.5` became **15.000.005 đ** — no message, Create
 * still enabled. Nothing here fixes up a number: a cell either holds one or is flagged.
 *
 * <p>Separators are the ones the app writes while typing — spaces and commas for a decimal currency, dots every three
 * for the dong — so a grouped amount still reads as itself. A dot in a dong amount is therefore never a decimal point
 * (the dong has no minor unit) and `1.500.0005` is as malformed as `abc`.
 */
export function wellFormedNumber(text: string, kind: EditableNumberProps["kind"], currencyCode: string): boolean {
  const compact = text.replace(/[\s,]/g, "")
  if (compact === "") return true
  if (kind === "integer") return /^\d+$/.test(compact)
  if (kind === "money" && billingCurrency(currencyCode).code === "VND") {
    const dong = compact.replace(/[₫đ]/g, "")
    return /^\d+$/.test(dong) || /^\d{1,3}(\.\d{3})+$/.test(dong)
  }
  return /^\d+(\.\d{1,2})?$/.test(compact)
}

/** What a cell says when it holds something that is not a number for it — the same texts the checks use (§18.2). */
function malformedMessage(kind: EditableNumberProps["kind"], currencyCode: string): string {
  if (kind === "integer") return COPY.V04
  if (kind === "percent") return COPY.V07
  return COPY.V05(billingCurrency(currencyCode).code === "VND" ? "1.250.000" : "120.50")
}

/** A number cell (QTY, RATE, DISC.): grouped while typing, parsed on commit, printed as the PDF prints it at rest. */
export const EditableNumber = forwardRef<HTMLInputElement, EditableNumberProps>(function EditableNumber(
  {
    field,
    value,
    onCommit,
    label,
    kind,
    currencyCode = "USD",
    display,
    align = "right",
    className,
    issue,
    min = 1,
    max = 100_000,
    disabled,
    onKeyDown,
  },
  ref,
) {
  const { mode } = usePaper()
  const [focused, setFocused] = useState(false)
  const [draft, setDraft] = useState("")
  const initial = useRef("")
  // QA S5 (BUG-S5-024): text this cell is holding that is not a number for it. Kept on screen (so the user sees what
  // they typed, not a number nobody asked for), reported as an error, and never parsed.
  const [malformed, setMalformed] = useState<string | null>(null)
  const report = useEditorIfAny()?.actions.reportMalformed
  const reportRef = useRef(report)
  useLayoutEffect(() => {
    reportRef.current = report
  })
  // A line removed (or a popover closed) while its cell held malformed text must not keep Create blocked.
  useEffect(() => () => reportRef.current?.(field, null), [field])

  if (mode === "preview") {
    return display ? (
      <span className={className} style={{ textAlign: align }}>
        {display}
      </span>
    ) : null
  }

  function toDraft(n: number | null): string {
    if (n === null) return ""
    if (kind === "money") return groupAmount(String(n), currencyCode)
    return String(n)
  }

  /**
   * Grouping is applied only to text that is already a number for this field; anything else is kept exactly as typed
   * (bounded) so {@link commit} can flag it. Grouping a well-formed amount loses nothing, so no value ever changes here.
   */
  function sanitize(raw: string): string {
    const text = raw.slice(0, MAX_NUMBER_TEXT)
    if (!wellFormedNumber(text, kind, currencyCode)) return text
    if (kind === "integer") return text.replace(/\D/g, "").slice(0, 6)
    if (kind === "money") return groupAmount(text, currencyCode)
    return sanitizePercent(text)
  }

  function parse(text: string): number | null {
    if (kind === "integer") return text === "" ? 0 : Number.parseInt(text, 10)
    if (kind === "money") return parseAmount(text, currencyCode) ?? value
    return text === "" ? null : Number(text)
  }

  function commit(text = draft) {
    if (!wellFormedNumber(text, kind, currencyCode)) {
      // Nothing is written: the figures keep the last number this cell held, and the field carries the error.
      setMalformed(text)
      report?.(field, malformedMessage(kind, currencyCode))
      return
    }
    setMalformed(null)
    report?.(field, null)
    const next = parse(text)
    if (next !== value) onCommit(next)
  }

  return (
    <div className="relative min-w-0">
      <input
        ref={ref}
        data-field={field}
        data-editable="true"
        data-issue={issue?.severity}
        aria-label={label}
        aria-invalid={issue?.severity === "error" ? true : undefined}
        aria-describedby={issue ? messageId(field) : undefined}
        inputMode={kind === "integer" ? "numeric" : "decimal"}
        autoComplete="off"
        disabled={disabled}
        value={focused ? draft : malformed ?? display}
        size={Math.max(3, (focused ? draft : malformed ?? display).length + 1)}
        onFocus={() => {
          setFocused(true)
          // Back into a cell still holding malformed text: the text itself, so it can be corrected rather than retyped.
          const text = malformed ?? toDraft(value)
          setDraft(text)
          initial.current = text
        }}
        onBlur={() => {
          setFocused(false)
          commit()
        }}
        onChange={(event) => setDraft(sanitize(event.target.value))}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (event.defaultPrevented) return
          if (event.key === "Escape" && draft !== initial.current) {
            event.preventDefault()
            setDraft(initial.current)
            return
          }
          if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
            event.preventDefault()
            commit()
            initial.current = draft
            return
          }
          if (kind === "integer" && (event.key === "ArrowUp" || event.key === "ArrowDown") && !event.altKey) {
            event.preventDefault()
            const current = Number.parseInt(draft || "0", 10) || 0
            const next = Math.min(max, Math.max(min, current + (event.key === "ArrowUp" ? 1 : -1)))
            setDraft(String(next))
          }
        }}
        className={cn(paperFieldClass, "tabular-nums", className)}
        style={{ textAlign: align }}
      />
      <FieldMessage field={field} issue={issue} className={align === "right" ? "justify-end text-right" : undefined} />
    </div>
  )
})

/** A paper region that opens a popover or a panel section: printed text at rest, a field's hover / focus look. */
export const PaperButton = forwardRef<
  HTMLButtonElement,
  ComponentProps<"button"> & { field: string; issue?: FieldIssue; align?: "left" | "right" }
>(function PaperButton({ field, issue, align = "left", className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      data-field={field}
      data-issue={issue?.severity}
      aria-invalid={issue?.severity === "error" ? true : undefined}
      aria-describedby={issue ? messageId(field) : undefined}
      className={cn(
        paperFieldClass,
        "group/paper-button inline-flex w-auto max-w-full cursor-pointer items-center gap-1",
        align === "right" ? "justify-end text-right" : "text-left",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
})
