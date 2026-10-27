"use client"

import { forwardRef } from "react"
import { Receipt, Send } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { COPY } from "../invoice-copy"
import type { EditorLayout } from "./editor-toolbar"

/**
 * The sticky bar under the editor (UX-SPEC §11): what will be invoiced on the left, Cancel and the one primary on the
 * right. The primary is never silently disabled: blocked, it stays focusable with `aria-disabled`, says why under the
 * summary and in its tooltip, and a press shows the first problem.
 */

export type PrimaryState = "ready" | "blocked" | "checking" | "creating"

export const BLOCKER_ID = "invoice-editor-blocker"

export interface ActionBarProps {
  layout: EditorLayout
  lineCount: number
  totalDue: string
  checkStatus: string | null
  /** A Retry for "Couldn't check the totals." */
  onRetryCheck: (() => void) | null
  sendStatus: string
  blocker: string | null
  state: PrimaryState
  sending: boolean
  onPrimary: () => void
  onCancel: () => void
  onBlockerClick: () => void
  mod: string
  /** Only Close (the plan gate). */
  closeOnly?: boolean
}

export const ActionBar = forwardRef<HTMLButtonElement, ActionBarProps>(function ActionBar(props, ref) {
  const { layout, state, sending } = props
  const label =
    state === "creating" ? (sending ? COPY.creatingAndSending : COPY.creating) : sending ? COPY.createAndSend : COPY.createInvoice
  const Icon = sending ? Send : Receipt
  const blocked = state === "blocked"

  if (props.closeOnly) {
    return (
      <div role="region" aria-label={COPY.aActionBar} className="flex h-16 shrink-0 items-center justify-end border-t border-border bg-card/95 px-4">
        <Button variant="ghost" size="lg" onClick={props.onCancel}>
          {COPY.close}
        </Button>
      </div>
    )
  }

  const primary = (
    <Button
      ref={ref}
      size="lg"
      data-primary
      aria-disabled={blocked || undefined}
      aria-describedby={props.blocker ? BLOCKER_ID : undefined}
      disabled={state === "creating"}
      focusableWhenDisabled
      onClick={props.onPrimary}
      className={cn(
        "gap-1.5",
        layout === "narrow" && "min-w-40",
        blocked && "cursor-not-allowed opacity-50 hover:bg-primary",
      )}
    >
      {state === "creating" || state === "checking" ? (
        <Spinner className="size-4" aria-hidden />
      ) : (
        <Icon className="size-4" aria-hidden />
      )}
      {label}
      {layout !== "narrow" && state !== "creating" && (
        <kbd className="rounded bg-primary-foreground/15 px-1 font-sans text-[11px]">{props.mod} ↵</kbd>
      )}
    </Button>
  )

  const primaryWithTip = props.blocker ? (
    <Tooltip>
      <TooltipTrigger render={primary} />
      <TooltipContent>{props.blocker}</TooltipContent>
    </Tooltip>
  ) : (
    primary
  )

  // QA S5 (BUG-S5-025): "Fix 1 highlighted field." takes you there in every layout. Only the narrow one was a button,
  // so on a wide screen the line named a problem and clicking it did nothing — the only way to the field was pressing
  // Create and reading where the focus landed.
  const blockerLine = props.blocker && (
    <p role="status" className="text-xs text-destructive">
      <button
        type="button"
        id={BLOCKER_ID}
        className="text-left underline-offset-2 hover:underline"
        onClick={props.onBlockerClick}
      >
        {props.blocker}
      </button>
    </p>
  )

  if (layout === "narrow") {
    return (
      <div
        role="region"
        aria-label={COPY.aActionBar}
        className="flex shrink-0 flex-col gap-1.5 border-t border-border bg-card/95 px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur"
      >
        {blockerLine}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{COPY.totalDue}</p>
            <p className="font-heading text-lg font-semibold text-foreground tabular-nums">{props.totalDue}</p>
          </div>
          {primaryWithTip}
        </div>
      </div>
    )
  }

  return (
    <div
      role="region"
      aria-label={COPY.aActionBar}
      className="flex min-h-16 shrink-0 items-center justify-between gap-4 border-t border-border bg-card/95 px-4 py-2 backdrop-blur"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="truncate text-sm text-foreground">
          {COPY.summary(props.lineCount, "").replace(/ $/, "")}{" "}
          <span className="font-heading font-semibold tabular-nums">{props.totalDue}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {props.checkStatus && (
            <span>
              {props.checkStatus}
              {props.onRetryCheck && (
                <Button variant="link" size="xs" className="ml-1 h-auto px-0" onClick={props.onRetryCheck}>
                  {COPY.retry}
                </Button>
              )}
            </span>
          )}
          <span>{props.sendStatus}</span>
        </p>
        {blockerLine}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="ghost" size="lg" onClick={props.onCancel} disabled={state === "creating"}>
          {COPY.cancel}
        </Button>
        {primaryWithTip}
      </div>
    </div>
  )
})
