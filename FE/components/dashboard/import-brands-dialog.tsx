"use client"

import { useRef, useState } from "react"
import { AlertCircle, Check, Upload } from "lucide-react"

import { ApiError, createClient } from "@/lib/api"
import type { ClientResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"

/** One row per line, at most this many, so a wrong file can't fire hundreds of writes. */
const MAX_ROWS = 200

/** What the dialog reads — the tip after its title, and still the dialog's accessible description. */
const IMPORT_HELP = (
  <>
    A CSV with a <code>brand</code> column and an optional <code>project</code> column. Nothing is written until you
    have seen what it would do.
  </>
)

type RowState = "new-brand" | "new-project" | "exists" | "invalid"

interface ParsedRow {
  brand: string
  project: string
  state: RowState
  reason: string
}

/**
 * Splits one CSV line, honouring quoted fields and `""` escapes — a brand called `Oak, Co.` is one field, not two.
 */
function splitLine(line: string): string[] {
  const out: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') {
        quoted = false
      } else {
        field += c
      }
    } else if (c === '"') {
      quoted = true
    } else if (c === ",") {
      out.push(field.trim())
      field = ""
    } else {
      field += c
    }
  }
  out.push(field.trim())
  return out
}

/**
 * VX-NAV-IMPORT-001 — bring brands and projects in from a spreadsheet.
 *
 * <p>Two columns, `brand` and `project` (a row with no project creates the brand alone). The file is read and
 * checked in the browser, and every row is shown with what it would do before anything is written — including the
 * ones that would do nothing, because "already there" is the answer people most need to see.
 *
 * <p>Only `.csv`: the app has no spreadsheet parser, and pretending to read `.xlsx` by extension would fail on the
 * first real file. Excel's own "Save as CSV" is the way in.
 */
export default function ImportBrandsDialog({
  open,
  onOpenChange,
  workspaceId,
  existing,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  /** The brands already in this workspace, with their projects — what the preview calls "already there". */
  existing: { id: number; name: string; children: { name: string }[] }[]
  onImported: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  // The dialog opens on the file chooser (the (?) in its header would otherwise take the first focus).
  const dropRef = useRef<HTMLButtonElement>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [rows, setRows] = useState<ParsedRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function reset() {
    setFileName(null)
    setRows(null)
    setError(null)
  }

  async function read(file: File | undefined) {
    if (!file) return
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv is read here. In Excel, use File → Save as → CSV.")
      return
    }
    setError(null)
    setFileName(file.name)
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0)
    if (lines.length === 0) {
      setRows([])
      return
    }

    // A header row is optional: if the first line names the columns, use their order; otherwise assume brand,project.
    const first = splitLine(lines[0]).map((c) => c.toLowerCase())
    const hasHeader = first.includes("brand") || first.includes("project")
    const brandAt = hasHeader ? Math.max(first.indexOf("brand"), 0) : 0
    const projectAt = hasHeader ? first.indexOf("project") : 1

    const seen = new Map<string, Set<string>>()
    for (const brand of existing) {
      seen.set(brand.name.toLowerCase(), new Set(brand.children.map((c) => c.name.toLowerCase())))
    }

    const parsed: ParsedRow[] = []
    for (const line of lines.slice(hasHeader ? 1 : 0).slice(0, MAX_ROWS)) {
      const cells = splitLine(line)
      const brand = (cells[brandAt] ?? "").trim()
      const project = projectAt >= 0 ? (cells[projectAt] ?? "").trim() : ""
      if (!brand) {
        parsed.push({ brand, project, state: "invalid", reason: "No brand name in this row" })
        continue
      }
      const key = brand.toLowerCase()
      const projects = seen.get(key)
      if (!projects) {
        seen.set(key, new Set(project ? [project.toLowerCase()] : []))
        parsed.push({
          brand,
          project,
          state: "new-brand",
          reason: project ? `New brand, with ${project}` : "New brand",
        })
        continue
      }
      if (!project) {
        parsed.push({ brand, project, state: "exists", reason: "Brand already exists" })
        continue
      }
      if (projects.has(project.toLowerCase())) {
        parsed.push({ brand, project, state: "exists", reason: "Project already exists" })
        continue
      }
      projects.add(project.toLowerCase())
      parsed.push({ brand, project, state: "new-project", reason: `New project under ${brand}` })
    }
    setRows(parsed)
  }

  const toCreate = (rows ?? []).filter((r) => r.state === "new-brand" || r.state === "new-project")

  /** Creates brands first, then their projects — a project needs its brand's id, which only exists once it does. */
  async function run() {
    setBusy(true)
    const byName = new Map<string, number>()
    for (const brand of existing) byName.set(brand.name.toLowerCase(), brand.id)
    let made = 0
    const failures: string[] = []

    for (const row of toCreate) {
      const key = row.brand.toLowerCase()
      try {
        if (!byName.has(key)) {
          const created: ClientResponse = (await createClient(workspaceId, { name: row.brand })).data
          byName.set(key, created.id)
          made++
        }
        if (row.project) {
          await createClient(workspaceId, { name: row.project, parentId: byName.get(key) })
          made++
        }
      } catch (err) {
        failures.push(`${row.project || row.brand}: ${err instanceof ApiError ? err.message : "failed"}`)
      }
    }

    setBusy(false)
    onImported()
    if (failures.length === 0) {
      toast.add({ type: "success", title: `Imported ${made} ${made === 1 ? "entry" : "entries"}` })
      reset()
      onOpenChange(false)
      return
    }
    toast.add({
      type: "error",
      title: made > 0 ? `Imported ${made}, ${failures.length} failed` : "Nothing was imported",
      description: failures[0],
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg" initialFocus={dropRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Import brands &amp; projects</DialogTitle>
            <HelpTip topic="Import brands & projects" content={IMPORT_HELP} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{IMPORT_HELP}</DialogDescription>
        </DialogHeader>

        {!rows ? (
          <button
            ref={dropRef}
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void read(e.dataTransfer.files?.[0])
            }}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border px-6 py-10 text-center transition-colors hover:bg-muted/30"
          >
            <Upload className="size-5 text-muted-foreground" />
            <span className="text-sm font-medium">Choose a file or drop it here</span>
            <span className="text-xs text-muted-foreground">.csv &middot; up to {MAX_ROWS} rows</span>
          </button>
        ) : (
          <div className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {rows.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">That file has no rows.</p>
            ) : (
              rows.map((row, index) => (
                <div key={index} className="flex items-center gap-2.5 px-3 py-2">
                  {row.state === "invalid" ? (
                    <AlertCircle className="size-4 shrink-0 text-destructive" />
                  ) : row.state === "exists" ? (
                    <Check className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <Check className="size-4 shrink-0 text-primary-ink" />
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{row.project || row.brand || "(empty row)"}</span>
                    <span
                      className={cn(
                        "truncate text-xs",
                        row.state === "invalid" ? "text-destructive" : "text-muted-foreground"
                      )}
                    >
                      {row.reason}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
        {fileName && rows && (
          <p className="text-xs text-muted-foreground">
            {fileName} &middot; {toCreate.length} to create, {(rows.length - toCreate.length)} skipped
          </p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            void read(e.target.files?.[0])
            e.target.value = ""
          }}
        />

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {rows && (
            <Button variant="ghost" disabled={busy} onClick={reset}>
              Choose another file
            </Button>
          )}
          <Button disabled={busy || !rows || toCreate.length === 0} onClick={() => void run()}>
            {busy ? "Importing…" : rows ? `Create ${toCreate.length}` : "Next"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
