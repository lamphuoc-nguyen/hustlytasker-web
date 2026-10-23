"use client"

import { useRef, useState } from "react"

import { ApiError, HQ_BOARD_NO_ACCESS, HQ_NOT_EDITOR } from "@/lib/api"
import type { HqBoard, HqFolder } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"

/** Select value for "not in a folder". */
const NO_FOLDER = "none"

/** Who sees a board — said in the board dialog's help tip (and kept as the dialog's description). */
const BOARD_SCOPE_NOTE = "Only your agency sees HQ boards — clients never do."

export function hqErrorMessage(err: unknown, fallback: string) {
  if (err instanceof ApiError && err.code === HQ_NOT_EDITOR) return "Only its creator or an agency Owner or Admin can change this."
  // VX-R14 — a members-only board: say that, rather than leaving someone to wonder what broke.
  if (err instanceof ApiError && err.code === HQ_BOARD_NO_ACCESS) {
    return "This board is open to specific members — ask one of them, or an agency Owner or Admin, to add you."
  }
  if (err instanceof Error && !(err instanceof ApiError)) return err.message
  return err instanceof ApiError ? err.message : fallback
}

/** Runs `action`, keeping the dialog open with the error when it fails, closing it when it succeeds. */
function useSubmit(onClose: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      onClose()
    } catch (err) {
      setError(hqErrorMessage(err, "Something went wrong. Try again."))
      setBusy(false)
    }
  }
  return { busy, error, run }
}

/**
 * VX-R13 — what a new board's columns are called. Not templates in any bigger sense: nothing is pre-filled, and these
 * are the same free-form columns the board would have had, renamable on the board itself.
 */
const STARTING_POINTS = {
  BLANK: { label: "A plain board", stages: ["To do", "In progress", "Done"] },
  HANDBOOK: { label: "Handbook or SOPs", stages: ["Draft", "In review", "Published"] },
  ONBOARDING: { label: "Client onboarding", stages: ["To prepare", "Sent", "Confirmed"] },
  OPERATIONS: { label: "Weekly operations", stages: ["This week", "Next up", "Done"] },
} as const
type StartingPointKey = keyof typeof STARTING_POINTS
const STARTING_POINT_KEYS = Object.keys(STARTING_POINTS) as StartingPointKey[]

/** New board, or edit a board's name / description / folder. */
export function BoardDialog({
  board,
  folders,
  initialFolderId = null,
  onClose,
  onSubmit,
}: {
  board?: HqBoard
  folders: HqFolder[]
  initialFolderId?: string | null
  onClose: () => void
  onSubmit: (values: {
    name: string
    description: string | null
    folderId: string | null
    stages?: string[]
  }) => Promise<void>
}) {
  const [name, setName] = useState(board?.name ?? "")
  const [description, setDescription] = useState(board?.description ?? "")
  const [folderId, setFolderId] = useState<string>(board ? (board.folderId ?? NO_FOLDER) : (initialFolderId ?? NO_FOLDER))
  const [startingPoint, setStartingPoint] = useState<StartingPointKey>("BLANK")
  const { busy, error, run } = useSubmit(onClose)
  // The (?) in the header would otherwise take the dialog's first focus; typing the name starts at once.
  const nameRef = useRef<HTMLInputElement>(null)
  const folderItems = [
    { value: NO_FOLDER, label: "No folder" },
    ...folders.map((f) => ({ value: f.id, label: f.name })),
  ]

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md" initialFocus={nameRef}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            void run(() =>
              onSubmit({
                name: name.trim(),
                description: description.trim() || null,
                folderId: folderId === NO_FOLDER ? null : folderId,
                ...(board ? {} : { stages: [...STARTING_POINTS[startingPoint].stages] }),
              })
            )
          }}
        >
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>{board ? "Edit board" : "New board"}</DialogTitle>
              <HelpTip topic={board ? "Edit board" : "New board"} content={BOARD_SCOPE_NOTE} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{BOARD_SCOPE_NOTE}</DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Name
            <Input ref={nameRef} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Production handbook" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Description <span className="text-xs font-normal text-muted-foreground">Optional</span>
            <Input
              value={description}
              maxLength={300}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. SOPs, checklists and editing standards"
            />
          </label>
          <div className="flex flex-col gap-1.5 text-sm font-medium">
            Folder
            <Select items={folderItems} value={folderId} onValueChange={(v) => v && setFolderId(v as string)}>
              <SelectTrigger className="w-full" aria-label="Folder">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {folderItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {/* VX-R13: a starting point names the board's columns and nothing else — no cards, no content. */}
          {!board && (
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <div className="flex items-center gap-1.5">
                <span>Start with</span>
                <HelpTip
                  label="About starting columns"
                  content="Column names only — the board starts empty, and every column can be renamed or removed later."
                />
              </div>
              <div className="flex flex-col gap-1.5">
                {STARTING_POINT_KEYS.map((key) => (
                  <label
                    key={key}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-lg border p-2.5",
                      startingPoint === key ? "border-primary bg-primary/5" : "border-border"
                    )}
                  >
                    <input
                      type="radio"
                      name="hq-starting-point"
                      className="mt-1"
                      checked={startingPoint === key}
                      onChange={() => setStartingPoint(key)}
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm">{STARTING_POINTS[key].label}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {STARTING_POINTS[key].stages.join(" · ")}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()} className="gap-2">
              {busy && <Spinner className="size-4" />}
              {board ? "Save" : "Create board"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Asks for one name — a new folder, a renamed folder, a new stage. */
export function NameDialog({
  title,
  label,
  placeholder,
  initialName = "",
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string
  label: string
  placeholder: string
  initialName?: string
  submitLabel: string
  onClose: () => void
  onSubmit: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const { busy, error, run } = useSubmit(onClose)
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) void run(() => onSubmit(name.trim()))
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label={label}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder={placeholder}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()} className="gap-2">
              {busy && <Spinner className="size-4" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  title: string
  description: string
  confirmLabel: string
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const { busy, error, run } = useSubmit(onClose)
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy} onClick={() => void run(onConfirm)} className="gap-2">
            {busy && <Spinner className="size-4" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
