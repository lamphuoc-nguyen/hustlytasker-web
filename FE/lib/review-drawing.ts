/**
 * A drawing on a review frame (or a PDF page), stored as a comment's `annotation` — free-form JSON on the backend, capped
 * at 64 KB serialized. Every coordinate is a fraction (0..1) of the video's picture (never the black letterbox around it),
 * so a drawing lands on the same spot at any player size, in full screen, with the side panel wide or narrow.
 *
 * Two formats exist:
 * - v1 `{kind:"freehand", v:1, strokes}` — every comment saved before video-review R6. Still read, never written.
 * - v2 `{kind:"shapes", v:2, items, atMs?}` — Pen, Line, Arrow and Rectangle (R6, spec §5.2). What new comments carry.
 *   `atMs` is the frame it was drawn on, when that isn't the comment's own moment: a range note's `timecodeMs` is the
 *   range's start, which says nothing about where inside the range the drawing belongs.
 *
 * `parseDrawing` reads both into the v2 shape list, so every screen renders one format.
 */

/** A v1 freehand stroke — also the payload of a v2 pen shape. */
export interface DrawingStroke {
  color: string
  /** Line width as a fraction of the frame's width — scales with the player like the points do. */
  width: number
  points: [number, number][]
}

export type DrawingTool = "pen" | "line" | "arrow" | "rect"

export type DrawingShape =
  | ({ tool: "pen" } & DrawingStroke)
  | { tool: "line" | "arrow"; color: string; width: number; from: [number, number]; to: [number, number] }
  | { tool: "rect"; color: string; width: number; x: number; y: number; w: number; h: number }

/** The format new comments are saved in. */
export interface Drawing {
  kind: "shapes"
  v: 2
  items: DrawingShape[]
  atMs?: number
}

/** The format comments were saved in before R6 — read only. */
export interface LegacyDrawing {
  kind: "freehand"
  v: 1
  strokes: DrawingStroke[]
}

export const DRAWING_COLORS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#ffffff"] as const
export const DRAWING_STROKE_WIDTH = 0.006
export const DRAWING_TOOLS: { tool: DrawingTool; label: string }[] = [
  { tool: "pen", label: "Pen" },
  { tool: "line", label: "Line" },
  { tool: "arrow", label: "Arrow" },
  { tool: "rect", label: "Rectangle" },
]

/** Stay well under the backend's 64 KB cap: ~15 bytes a point. */
const MAX_POINTS = 3000
/** A line, arrow or rectangle smaller than this (a click without a drag) is not a shape. */
const MIN_SHAPE_SIZE = 0.004

/** Drops points closer than ~0.3% of the frame to the previous one — a drag at 60 fps otherwise records thousands. */
export function addPoint(points: [number, number][], point: [number, number]): [number, number][] {
  const last = points.at(-1)
  if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.003) return points
  return [...points, roundPoint(point)]
}

function round(n: number) {
  return Math.round(Math.min(Math.max(n, 0), 1) * 10_000) / 10_000
}

function roundPoint(point: [number, number]): [number, number] {
  return [round(point[0]), round(point[1])]
}

/**
 * The shape a drag from `start` to `end` makes with `tool` (both in 0..1 of the picture). Pen shapes are built point by
 * point with {@link addPoint} instead; for a pen this returns the two-point stroke a click leaves (a dot).
 */
export function shapeFromDrag(
  tool: DrawingTool,
  color: string,
  width: number,
  start: [number, number],
  end: [number, number]
): DrawingShape {
  const a = roundPoint(start)
  const b = roundPoint(end)
  if (tool === "pen") return { tool: "pen", color, width, points: [a, b] }
  if (tool === "rect") {
    return {
      tool: "rect",
      color,
      width,
      x: Math.min(a[0], b[0]),
      y: Math.min(a[1], b[1]),
      w: round(Math.abs(b[0] - a[0])),
      h: round(Math.abs(b[1] - a[1])),
    }
  }
  return { tool, color, width, from: a, to: b }
}

/** False for a line/arrow/rectangle made by a click without a drag — nothing worth saving. A pen dot counts. */
export function isMeaningfulShape(shape: DrawingShape): boolean {
  if (shape.tool === "pen") return shape.points.length > 0
  if (shape.tool === "rect") return shape.w >= MIN_SHAPE_SIZE && shape.h >= MIN_SHAPE_SIZE
  return Math.hypot(shape.to[0] - shape.from[0], shape.to[1] - shape.from[1]) >= MIN_SHAPE_SIZE
}

export function pointCount(shapes: DrawingShape[]) {
  return shapes.reduce((sum, s) => sum + (s.tool === "pen" ? s.points.length : 2), 0)
}

export function drawingTooLarge(shapes: DrawingShape[]) {
  return pointCount(shapes) > MAX_POINTS
}

/** What a new comment saves: always v2. */
export function toAnnotation(shapes: DrawingShape[], atMs?: number): Drawing {
  return atMs === undefined ? { kind: "shapes", v: 2, items: shapes } : { kind: "shapes", v: 2, items: shapes, atMs }
}

const isNum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n)
const isPoint = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every(isNum)

function isStroke(s: unknown): s is DrawingStroke {
  if (!s || typeof s !== "object") return false
  const stroke = s as Partial<DrawingStroke>
  return typeof stroke.color === "string" && isNum(stroke.width) && Array.isArray(stroke.points) && stroke.points.every(isPoint)
}

function isShape(s: unknown): s is DrawingShape {
  if (!s || typeof s !== "object") return false
  const shape = s as Record<string, unknown>
  if (typeof shape.color !== "string" || !isNum(shape.width)) return false
  switch (shape.tool) {
    case "pen":
      return isStroke(shape)
    case "line":
    case "arrow":
      return isPoint(shape.from) && isPoint(shape.to)
    case "rect":
      return isNum(shape.x) && isNum(shape.y) && isNum(shape.w) && isNum(shape.h)
    default:
      return false
  }
}

/**
 * A comment's annotation as shapes this page can show — v2 as saved, v1 freehand strokes as pen shapes — or null for
 * anything else (an unknown or malformed annotation, or one with nothing drawable left).
 */
export function parseDrawing(annotation: unknown): Drawing | null {
  if (!annotation || typeof annotation !== "object") return null
  const a = annotation as { kind?: unknown; strokes?: unknown; items?: unknown; atMs?: unknown }
  let items: DrawingShape[] = []
  if (a.kind === "freehand" && Array.isArray(a.strokes)) {
    items = a.strokes.filter(isStroke).map((s) => ({ tool: "pen" as const, color: s.color, width: s.width, points: s.points }))
  } else if (a.kind === "shapes" && Array.isArray(a.items)) {
    items = a.items.filter(isShape)
  } else {
    return null
  }
  return items.length > 0 ? toAnnotation(items, isNum(a.atMs) ? a.atMs : undefined) : null
}

/* ─────────────────────────────────────────────
   Draft history: Undo / Redo act on the shapes of the drawing being made only — never on a saved comment.
───────────────────────────────────────────── */

export interface DrawingDraft {
  shapes: DrawingShape[]
  /** Undone shapes, the most recent last — Redo puts them back; a new shape clears them. */
  redo: DrawingShape[]
}

export function addShape(draft: DrawingDraft, shape: DrawingShape): DrawingDraft {
  return { shapes: [...draft.shapes, shape], redo: [] }
}

export function undoShape(draft: DrawingDraft): DrawingDraft {
  const last = draft.shapes.at(-1)
  if (!last) return draft
  return { shapes: draft.shapes.slice(0, -1), redo: [...draft.redo, last] }
}

export function redoShape(draft: DrawingDraft): DrawingDraft {
  const next = draft.redo.at(-1)
  if (!next) return draft
  return { shapes: [...draft.shapes, next], redo: draft.redo.slice(0, -1) }
}
