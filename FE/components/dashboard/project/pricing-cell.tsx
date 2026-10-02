"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatUsd, formatVnd } from "@/lib/format-money"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

export interface TaskPricing {
  /** What the client pays for the task — agency revenue, admin-only. */
  clientUSD: number
  /** What the editor is paid for it — their wage, counted on the payroll. */
  editorVND: number
}

interface PricingCellProps {
  /** Null for a non-admin: client price is the agency's revenue (HustlyTasker's rule). */
  clientUSD: number | null
  /** Null unless the caller is an admin or the task's own editor. */
  editorVND: number | null
  /** Workspace ADMIN+ edit; everyone else reads what they're allowed to see. */
  canEdit: boolean
  /** Resolves to an error message, or null once saved. */
  onSave: (pricing: TaskPricing) => Promise<string | null>
}

/** "$1,200" for whole dollars, "$45.50" when there are cents — the shared formatter rounds cents away. */
const USD_CENTS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 })
const usd = (amount: number) => (Number.isInteger(amount) ? formatUsd(amount) : USD_CENTS.format(amount))

/** Dollars: blank is 0; cents allowed ("12.50"), thousands commas ignored. */
function parseUsd(raw: string): number | null {
  const cleaned = raw.replace(/[\s,$]/g, "")
  if (cleaned === "") return 0
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  return Number(cleaned)
}

/** Dong: blank is 0; whole numbers only, with "." / "," / spaces as thousands separators ("2.500.000"). */
function parseVnd(raw: string): number | null {
  const cleaned = raw.replace(/[\s,.đ]/g, "")
  if (cleaned === "") return 0
  if (!/^\d+$/.test(cleaned)) return null
  return Number(cleaned)
}

/**
 * The task list's Pricing column, after HustlyTasker's finance card: two amounts on one task — "Client ($)", what the
 * client is billed, and "Editor (VND)", what the editor earns. An admin clicks the cell to change both; the server
 * recomputes the profit from them and refuses changes once the month's payroll is closed.
 */
export default function PricingCell({ clientUSD, editorVND, canEdit, onSave }: PricingCellProps) {
  const [open, setOpen] = useState(false)
  const [client, setClient] = useState("")
  const [editor, setEditor] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const hasClient = clientUSD != null && clientUSD > 0
  const hasEditor = editorVND != null && editorVND > 0

  const summary = (
    <span className="flex min-w-0 flex-col items-start leading-tight">
      {clientUSD != null && (
        <span className={cn("truncate text-sm tabular-nums", !hasClient && "text-muted-foreground")}>
          {hasClient ? usd(clientUSD) : "$ —"}
        </span>
      )}
      {editorVND != null ? (
        <span className={cn("truncate text-xs tabular-nums text-muted-foreground")}>
          {hasEditor ? formatVnd(editorVND) : "— đ"}
        </span>
      ) : (
        clientUSD == null && <span className="text-sm text-muted-foreground">—</span>
      )}
    </span>
  )

  if (!canEdit) return summary

  function openWith(next: boolean) {
    if (next) {
      setClient(clientUSD ? String(clientUSD) : "")
      setEditor(editorVND ? String(editorVND) : "")
      setError(null)
    }
    setOpen(next)
  }

  async function save() {
    if (saving) return
    const clientValue = parseUsd(client)
    const editorValue = parseVnd(editor)
    if (clientValue === null || editorValue === null) {
      setError("Numbers only — dollars may have cents, dong is a whole amount.")
      return
    }
    if (clientValue === (clientUSD ?? 0) && editorValue === (editorVND ?? 0)) {
      setOpen(false)
      return
    }
    setSaving(true)
    const failure = await onSave({ clientUSD: clientValue, editorVND: editorValue })
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={openWith}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Edit pricing"
            title="Edit pricing"
            className="flex w-full min-w-0 items-center rounded-md px-1.5 py-1 text-left hover:bg-muted"
          />
        }
      >
        {hasClient || hasEditor ? summary : <span className="text-xs text-muted-foreground">Set price</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <p className="text-sm font-semibold">Pricing</p>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Client ($)</span>
            <input
              autoFocus
              inputMode="decimal"
              value={client}
              onChange={(e) => {
                setClient(e.target.value)
                if (error) setError(null)
              }}
              placeholder="0"
              className="h-8 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:border-ring"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Editor (VND)</span>
            <input
              inputMode="numeric"
              value={editor}
              onChange={(e) => {
                setEditor(e.target.value)
                if (error) setError(null)
              }}
              placeholder="0"
              className="h-8 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:border-ring"
            />
          </label>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              Save
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}
