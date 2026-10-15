"use client"

import { ArrowUpRight, Minus, PenLine, Redo2, Square, Undo2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { DRAWING_COLORS, DRAWING_TOOLS, type DrawingTool } from "@/lib/review-drawing"
import { Button } from "@/components/ui/button"

const TOOL_ICONS: Record<DrawingTool, React.ComponentType<{ className?: string }>> = {
  pen: PenLine,
  line: Minus,
  arrow: ArrowUpRight,
  rect: Square,
}

/**
 * The tools of a drawing being made (video-review R6, spec §5.2): Pen / Line / Arrow / Rectangle, the five colours,
 * Undo / Redo of the draft's own shapes, and the parent's own buttons (Cancel, Done) after them. Shared by the team's
 * review page and the client's review link, so both draw the same way.
 */
export default function DrawingToolbar({
  tool,
  onToolChange,
  color,
  onColorChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  children,
  className,
}: {
  tool: DrawingTool
  onToolChange: (tool: DrawingTool) => void
  color: string
  onColorChange: (color: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  /** Where the drawing is pinned, Cancel, Done — whatever the screen adds after the tools. */
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div role="toolbar" aria-label="Drawing tools" className={cn("flex items-center gap-1.5", className)}>
      <div className="flex items-center gap-0.5" role="group" aria-label="Shape">
        {DRAWING_TOOLS.map(({ tool: option, label }) => {
          const Icon = TOOL_ICONS[option]
          return (
            <Button
              key={option}
              variant={tool === option ? "secondary" : "ghost"}
              size="icon-sm"
              aria-label={label}
              aria-pressed={tool === option}
              title={label}
              onClick={() => onToolChange(option)}
            >
              <Icon className="size-3.5" />
            </Button>
          )
        })}
      </div>
      <span aria-hidden className="h-4 w-px bg-border" />
      <div className="flex items-center gap-1" role="group" aria-label="Colour">
        {DRAWING_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Draw in ${c}`}
            aria-pressed={color === c}
            onClick={() => onColorChange(c)}
            className={cn(
              "size-5 rounded-full border border-border",
              color === c && "ring-2 ring-ring ring-offset-1 ring-offset-background"
            )}
            style={{ background: c }}
          />
        ))}
      </div>
      <span aria-hidden className="h-4 w-px bg-border" />
      <Button variant="ghost" size="icon-sm" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={onUndo}>
        <Undo2 className="size-3.5" />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={onRedo}>
        <Redo2 className="size-3.5" />
      </Button>
      {children}
    </div>
  )
}
