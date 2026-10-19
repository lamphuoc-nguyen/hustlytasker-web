"use client"

import { useEffect, useRef } from "react"
import { CheckCircle2, Info, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { COPY } from "../invoice-copy"

/** "Close without creating the invoice?" — Keep editing (focused first) or Close (keeps the draft). */
export function LeaveConfirmDialog({
  open,
  onKeepEditing,
  onClose,
}: {
  open: boolean
  onKeepEditing: () => void
  onClose: () => void
}) {
  const keepRef = useRef<HTMLButtonElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onKeepEditing()
      }}
    >
      <DialogContent forceBackdrop showClose={false} className="sm:max-w-md" initialFocus={keepRef}>
        <DialogHeader>
          <DialogTitle>{COPY.C01}</DialogTitle>
          <DialogDescription>{COPY.C02}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={keepRef} variant="outline" onClick={onKeepEditing}>
            {COPY.keepEditing}
          </Button>
          <Button variant="destructive" onClick={onClose}>
            {COPY.closeAnyway}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** One polite and one assertive region; typing is never announced. */
export function LiveRegions({ polite, assertive }: { polite: string; assertive: string }) {
  return (
    <>
      <div aria-live="polite" role="status" className="sr-only" data-live="polite">
        {polite}
      </div>
      <div aria-live="assertive" role="alert" className="sr-only" data-live="assertive">
        {assertive}
      </div>
    </>
  )
}

export interface EditorToastItem {
  id: number
  title: string
  description?: string
  action?: { label: string; onClick: () => void }
  /**
   * The history step this toast's Undo reverts: the toast goes as soon as that step is no longer the newest one (another
   * edit, or Ctrl+Z), so its Undo can never revert something else.
   */
  stepId?: string
}

const TOAST_MS = 6000

/**
 * The editor's own toasts (Line removed · Undo, Line duplicated…). The app's toasts render under this full-screen modal
 * (and are hidden from assistive tech while it is open), so the editor shows them inside itself, in the same style.
 */
export function EditorToasts({ items, onDismiss }: { items: EditorToastItem[]; onDismiss: (id: number) => void }) {
  return (
    // Within the canvas on a phone (16px from both edges); a 24rem column at the right from `sm` up.
    <div className="pointer-events-none absolute right-4 bottom-20 left-4 z-30 flex flex-col-reverse gap-2 sm:left-auto sm:w-full sm:max-w-sm">
      {items.map((item) => (
        <EditorToast key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  )
}

function EditorToast({ item, onDismiss }: { item: EditorToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), TOAST_MS)
    return () => clearTimeout(timer)
  }, [item.id, onDismiss])
  const Icon = item.action ? Info : CheckCircle2
  return (
    <div
      role="status"
      className="pointer-events-auto w-full rounded-xl bg-popover px-4 py-3 text-popover-foreground shadow-lg ring-1 ring-foreground/10 animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none"
    >
      <div className="flex items-start gap-2.5">
        <Icon
          className={item.action ? "mt-0.5 size-4.5 shrink-0 text-primary-ink" : "mt-0.5 size-4.5 shrink-0 text-emerald-600 dark:text-emerald-400"}
          strokeWidth={2.5}
          aria-hidden
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-sm font-semibold text-foreground">{item.title}</p>
          {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick()
                onDismiss(item.id)
              }}
              className="mt-1.5 w-fit rounded text-sm font-semibold text-primary-ink underline underline-offset-2 outline-none hover:text-primary-ink/80 focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {item.action.label}
            </button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={COPY.dismiss}
          className="-mt-0.5 -mr-1 text-muted-foreground"
          onClick={() => onDismiss(item.id)}
        >
          <X />
        </Button>
      </div>
    </div>
  )
}
