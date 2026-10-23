"use client"

import * as React from "react"
import { CircleHelp } from "lucide-react"

import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

type HelpTipProps = {
  /**
   * The description itself: what the feature, section or field does. Plain text or simple inline markup — no links or
   * buttons, a tooltip can't be tabbed into. An array is read as separate paragraphs.
   */
  content: React.ReactNode
  /** What the tip is about. The button is announced as "About {topic}". */
  topic?: string
  /** The button's full accessible name, when "About {topic}" doesn't read well. Wins over `topic`. */
  label?: string
  side?: React.ComponentProps<typeof TooltipContent>["side"]
  align?: React.ComponentProps<typeof TooltipContent>["align"]
  /**
   * Id for the description element. Pass it when a control should keep the description too — e.g. a switch or input
   * whose `aria-describedby` pointed at the help text that this tip replaces.
   */
  descriptionId?: string
  /**
   * `inverse` for a (?) on a dark surface that stays dark in both themes — the black player/compare pane: the muted
   * glyph would vanish there, so it takes the white family of the text around it. The tooltip itself is unchanged.
   */
  tone?: "default" | "inverse"
  /** Classes for the (?) button, e.g. to nudge its vertical alignment next to a large heading. */
  className?: string
}

const TONES = {
  default:
    "text-muted-foreground hover:text-foreground focus-visible:text-foreground focus-visible:ring-ring/50 data-popup-open:text-foreground",
  inverse:
    "text-white/60 hover:text-white focus-visible:text-white focus-visible:ring-white/50 data-popup-open:text-white",
} as const

// Whether the focus being handled right now arrived by the Tab key. Only then does focus open a tip: focus that code
// moves (a dialog focusing its first button as it opens, focus restored after a menu closes) leaves it closed.
// Read by the tip's focus handler, which runs after this capture-phase `focusin` listener for the same event.
let tabPending = false
let focusCameFromTab = false
let tabTracking = false

function trackTabFocus() {
  if (tabTracking || typeof document === "undefined") return
  tabTracking = true
  document.addEventListener("keydown", (event) => void (tabPending = event.key === "Tab"), true)
  document.addEventListener("pointerdown", () => void (tabPending = false), true)
  document.addEventListener(
    "focusin",
    () => {
      focusCameFromTab = tabPending
      tabPending = false
    },
    true
  )
}

/**
 * A small (?) after a title or a field label that holds the sentence explaining it. The explanation used to sit under
 * the label as muted text on every screen; it now waits behind the icon until someone asks for it.
 *
 * It opens on hover and when someone tabs to it (the design system's tooltip), and a tap toggles it — touch screens
 * have neither hover nor a visible focus, so the tooltip alone would never open there. Focus that a script moves onto
 * it — a dialog focusing its first button as it opens — doesn't open it. Screen readers get the description as the
 * button's accessible description whether or not the tooltip is showing.
 *
 * Place it *next to* a heading or `<label>`, not inside one, so it doesn't become part of their accessible name:
 *
 * ```tsx
 * <div className="flex items-center gap-1.5">
 *   <h2 className="text-sm font-semibold">Payroll</h2>
 *   <HelpTip topic="Payroll" content="How Monthly rank counts adjustments." />
 * </div>
 * ```
 */
export function HelpTip({
  content,
  topic,
  label,
  side = "top",
  align = "center",
  descriptionId: descriptionIdProp,
  tone = "default",
  className,
}: HelpTipProps) {
  const [open, setOpen] = React.useState(false)
  // The pointer that started the current press: a touch or pen tap toggles; a mouse already opened it by hovering.
  const pointerType = React.useRef<string>("")
  const triggerId = React.useId()
  const generatedDescriptionId = React.useId()
  const descriptionId = descriptionIdProp ?? generatedDescriptionId

  const name = label ?? (topic ? `About ${topic}` : "More information")
  const paragraphs = Array.isArray(content) ? (content as React.ReactNode[]) : null

  React.useEffect(trackTabFocus, [])

  return (
    <Tooltip
      open={open}
      onOpenChange={(next, details) => {
        if (next && details.reason === "trigger-focus" && !focusCameFromTab) return
        setOpen(next)
      }}
      triggerId={triggerId}
    >
      <TooltipTrigger
        id={triggerId}
        type="button"
        data-slot="help-tip"
        data-tone={tone}
        aria-label={name}
        aria-describedby={descriptionId}
        // A press on the (?) is a request to read it, not to dismiss it.
        closeOnClick={false}
        onPointerDown={(event) => {
          pointerType.current = event.pointerType
        }}
        onClick={(event) => {
          // Inside a form this must not submit; inside a clickable row or card it must not open the row.
          event.preventDefault()
          event.stopPropagation()
          const by = pointerType.current
          pointerType.current = ""
          if (by === "touch" || by === "pen") setOpen((current) => !current)
          else setOpen(true)
        }}
        className={cn(
          // 16 px glyph box with a larger invisible hit area for fingers.
          "relative inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full align-middle transition-colors outline-none focus-visible:ring-2",
          "after:absolute after:-inset-1.5 after:content-['']",
          TONES[tone],
          className
        )}
      >
        <CircleHelp className="size-3.5" aria-hidden="true" />
      </TooltipTrigger>
      {/* The description for assistive tech: referenced by aria-describedby, never shown or read twice. */}
      <span id={descriptionId} hidden>
        {paragraphs
          ? paragraphs.map((part, i) => (
              <React.Fragment key={i}>
                {i > 0 && " "}
                {part}
              </React.Fragment>
            ))
          : content}
      </span>
      <TooltipContent
        side={side}
        align={align}
        sideOffset={6}
        className="block w-max max-w-[min(300px,calc(100vw-2rem))] text-left text-[13px] leading-snug font-normal text-pretty whitespace-normal"
      >
        {paragraphs
          ? paragraphs.map((part, i) => (
              <span key={i} className="block not-first:mt-1.5">
                {part}
              </span>
            ))
          : content}
      </TooltipContent>
    </Tooltip>
  )
}

export default HelpTip
