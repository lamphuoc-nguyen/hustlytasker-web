"use client"

import type { ComponentType } from "react"
import {
  Eye,
  FileText,
  History,
  Keyboard,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  Settings2,
  Undo2,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { COPY } from "../invoice-copy"
import { stepZoom, ZOOM_OPTIONS, type PaperZoom } from "../paper-metrics"

export type EditorMode = "edit" | "preview"
export type EditorLayout = "wide" | "medium" | "narrow"

/**
 * The mode switch — the design system's SegmentedToggle look, with the toggle semantics it doesn't have yet
 * (`role="group"` + `aria-pressed`). SegmentedToggle itself has 13 callers, so it isn't changed for this.
 */
export function ModeToggle({ mode, onChange }: { mode: EditorMode; onChange: (mode: EditorMode) => void }) {
  const options: { value: EditorMode; label: string; icon: ComponentType<{ className?: string }> }[] = [
    { value: "edit", label: COPY.modeEdit, icon: Pencil },
    { value: "preview", label: COPY.modePreview, icon: Eye },
  ]
  return (
    <div
      role="group"
      aria-label={COPY.modeGroup}
      className="no-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border p-1"
    >
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" />
          {label}
        </button>
      ))}
    </div>
  )
}

function IconButton({
  label,
  shortcut,
  onClick,
  disabled,
  children,
}: {
  label: string
  shortcut?: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{shortcut ? `${label} (${shortcut})` : label}</TooltipContent>
    </Tooltip>
  )
}

export function ZoomControl({
  zoom,
  onZoomChange,
  canvasWidth,
  compact,
}: {
  zoom: PaperZoom
  onZoomChange: (zoom: PaperZoom) => void
  canvasWidth: number
  compact?: boolean
}) {
  return (
    <div className="flex items-center gap-0.5">
      {!compact && (
        <IconButton label={COPY.zoomOut} onClick={() => onZoomChange(stepZoom(zoom, canvasWidth, -1))}>
          <Minus />
        </IconButton>
      )}
      <Select items={ZOOM_OPTIONS} value={zoom} onValueChange={(value) => value && onZoomChange(value as PaperZoom)}>
        <SelectTrigger aria-label={COPY.zoom} className="h-7 min-w-[5.5rem] justify-between">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ZOOM_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!compact && (
        <IconButton label={COPY.zoomIn} onClick={() => onZoomChange(stepZoom(zoom, canvasWidth, 1))}>
          <Plus />
        </IconButton>
      )}
    </div>
  )
}

export interface ShortcutRow {
  action: string
  keys: string
}

export function shortcutRows(mod: string): ShortcutRow[] {
  return [
    { action: COPY.scCreate, keys: `${mod} ↵` },
    { action: COPY.scEscape, keys: "Esc" },
    { action: COPY.scUndo, keys: `${mod} Z` },
    { action: COPY.scRedo, keys: `${mod} ⇧ Z` },
    { action: COPY.scMove, keys: "Alt ⇧ ↑ / ↓" },
    { action: COPY.scPickUp, keys: "Space on ⋮⋮" },
    { action: COPY.scRemove, keys: "Del on ⋮⋮" },
    { action: COPY.scNext, keys: "↵ in a description" },
    { action: COPY.scShow, keys: "?" },
  ]
}

export function ShortcutsPopover({
  open,
  onOpenChange,
  mod,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mod: string
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label={COPY.shortcuts} />} />
          }
        >
          <Keyboard />
        </TooltipTrigger>
        <TooltipContent>{`${COPY.shortcuts} (?)`}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-72 gap-1.5">
        <p className="text-xs font-semibold text-muted-foreground">{COPY.shortcuts}</p>
        <ul className="flex flex-col gap-1">
          {shortcutRows(mod).map((row) => (
            <li key={row.action} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-muted-foreground">{row.action}</span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap text-foreground">
                {row.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

export interface EditorToolbarProps {
  clientName: string
  layout: EditorLayout
  mode: EditorMode
  onModeChange: (mode: EditorMode) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  zoom: PaperZoom
  onZoomChange: (zoom: PaperZoom) => void
  canvasWidth: number
  draftSaved: boolean
  settingsAttention: number
  onOpenSettings: () => void
  shortcutsOpen: boolean
  onShortcutsOpenChange: (open: boolean) => void
  onOpenPdf: (() => void) | null
  pdfLoading: boolean
  onClose: () => void
  mod: string
  closeDisabled: boolean
}

export function EditorToolbar(props: EditorToolbarProps) {
  const { layout, mode, mod } = props
  const title = (
    <div className="flex min-w-0 items-baseline gap-2">
      <p className="truncate font-heading text-base font-semibold text-foreground" aria-hidden>
        {COPY.title}
      </p>
      <p className="truncate text-sm text-muted-foreground" aria-hidden>
        {COPY.subtitle(props.clientName)}
      </p>
      {props.draftSaved &&
        (layout === "wide" ? (
          <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground lg:inline-flex">
            <History className="size-3" aria-hidden />
            {COPY.draftSaved}
          </span>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={<span className="inline-flex shrink-0 text-muted-foreground" role="img" aria-label={COPY.draftSaved} />}
            >
              <History className="size-3" />
            </TooltipTrigger>
            <TooltipContent>{COPY.draftSaved}</TooltipContent>
          </Tooltip>
        ))}
    </div>
  )

  const close = (
    <IconButton label={COPY.close} shortcut="Esc" onClick={props.onClose} disabled={props.closeDisabled}>
      <X />
    </IconButton>
  )

  if (layout === "narrow") {
    return (
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-2">
        <Button variant="ghost" size="icon-lg" aria-label={COPY.close} onClick={props.onClose} disabled={props.closeDisabled}>
          <X />
        </Button>
        <div className="min-w-0 flex-1">{title}</div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" aria-label={COPY.moreActions} />}>
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem disabled={!props.canUndo} onClick={props.onUndo}>
              <Undo2 aria-hidden />
              {COPY.undo}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!props.canRedo} onClick={props.onRedo}>
              <Redo2 aria-hidden />
              {COPY.redo}
            </DropdownMenuItem>
            {props.onOpenPdf && (
              <DropdownMenuItem onClick={props.onOpenPdf}>
                <FileText aria-hidden />
                {COPY.openPdfPreview}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    )
  }

  return (
    <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border bg-card px-4">
      {title}
      <ModeToggle mode={mode} onChange={props.onModeChange} />
      <div className="flex items-center justify-end gap-1">
        {layout === "wide" ? (
          <>
            <IconButton label={COPY.undo} shortcut={`${mod}+Z`} onClick={props.onUndo} disabled={!props.canUndo}>
              <Undo2 />
            </IconButton>
            <IconButton label={COPY.redo} shortcut={`${mod}+Shift+Z`} onClick={props.onRedo} disabled={!props.canRedo}>
              <Redo2 />
            </IconButton>
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            <ZoomControl zoom={props.zoom} onZoomChange={props.onZoomChange} canvasWidth={props.canvasWidth} />
            <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            {props.onOpenPdf && (
              <IconButton label={COPY.openPdfPreview} onClick={props.onOpenPdf} disabled={props.pdfLoading}>
                {props.pdfLoading ? <Spinner className="size-4" /> : <FileText />}
              </IconButton>
            )}
            <ShortcutsPopover open={props.shortcutsOpen} onOpenChange={props.onShortcutsOpenChange} mod={mod} />
          </>
        ) : (
          <>
            <ZoomControl zoom={props.zoom} onZoomChange={props.onZoomChange} canvasWidth={props.canvasWidth} compact />
            <Button
              variant="outline"
              size="sm"
              onClick={props.onOpenSettings}
              aria-label={props.settingsAttention > 0 ? COPY.settingsAttention(props.settingsAttention) : COPY.settings}
              className="relative"
            >
              <Settings2 />
              {COPY.settings}
              {props.settingsAttention > 0 && (
                <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-destructive" aria-hidden />
              )}
            </Button>
            <ShortcutsPopover open={props.shortcutsOpen} onOpenChange={props.onShortcutsOpenChange} mod={mod} />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={COPY.moreActions} />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem disabled={!props.canUndo} onClick={props.onUndo}>
                  <Undo2 aria-hidden />
                  {COPY.undo}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!props.canRedo} onClick={props.onRedo}>
                  <Redo2 aria-hidden />
                  {COPY.redo}
                </DropdownMenuItem>
                {props.onOpenPdf && (
                  <DropdownMenuItem onClick={props.onOpenPdf}>
                    <FileText aria-hidden />
                    {COPY.openPdfPreview}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
        {close}
      </div>
    </header>
  )
}
