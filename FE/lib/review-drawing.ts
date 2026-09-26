/**
 * A freehand drawing on a review frame, stored as a comment's `annotation` (free-form JSON on the backend, capped at
 * 64 KB serialized). Points are fractions of the video frame (0..1), so a drawing lines up at any player size.
 */
export interface DrawingStroke {
  color: string
  /** Line width as a fraction of the frame's width — scales with the player like the points do. */
  width: number
  points: [number, number][]
}

export interface Drawing {
  kind: "freehand"
  v: 1
  strokes: DrawingStroke[]
}

export const DRAWING_COLORS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#ffffff"] as const
export const DRAWING_STROKE_WIDTH = 0.006

/** Stay well under the backend's 64 KB cap: ~15 bytes a point. */
const MAX_POINTS = 3000

/** Drops points closer than ~0.3% of the frame to the previous one — a drag at 60 fps otherwise records thousands. */
export function addPoint(points: [number, number][], point: [number, number]): [number, number][] {
  const last = points.at(-1)
  if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 0.003) return points
  return [...points, [round(point[0]), round(point[1])]]
}

function round(n: number) {
  return Math.round(Math.min(Math.max(n, 0), 1) * 10_000) / 10_000
}

export function pointCount(strokes: DrawingStroke[]) {
  return strokes.reduce((sum, s) => sum + s.points.length, 0)
}

export function drawingTooLarge(strokes: DrawingStroke[]) {
  return pointCount(strokes) > MAX_POINTS
}

export function toAnnotation(strokes: DrawingStroke[]): Drawing {
  return { kind: "freehand", v: 1, strokes }
}

/** A comment's annotation as a drawing this page can show, or null for anything else (or malformed). */
export function parseDrawing(annotation: unknown): Drawing | null {
  if (!annotation || typeof annotation !== "object") return null
  const a = annotation as Partial<Drawing>
  if (a.kind !== "freehand" || !Array.isArray(a.strokes)) return null
  const strokes = a.strokes.filter(
    (s): s is DrawingStroke =>
      !!s &&
      typeof s.color === "string" &&
      typeof s.width === "number" &&
      Array.isArray(s.points) &&
      s.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number"))
  )
  return strokes.length > 0 ? { kind: "freehand", v: 1, strokes } : null
}
