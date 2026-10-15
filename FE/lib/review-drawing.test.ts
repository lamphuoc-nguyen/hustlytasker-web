import { describe, expect, it } from "vitest"

import {
  addShape,
  drawingTooLarge,
  isMeaningfulShape,
  parseDrawing,
  redoShape,
  shapeFromDrag,
  toAnnotation,
  undoShape,
  type DrawingDraft,
  type DrawingShape,
} from "@/lib/review-drawing"

const RED = "#ef4444"
const W = 0.006

describe("parseDrawing — v1 comments saved before R6 keep rendering", () => {
  it("reads a v1 freehand annotation as pen shapes, points unchanged", () => {
    const v1 = {
      kind: "freehand",
      v: 1,
      strokes: [{ color: RED, width: W, points: [[0.1, 0.2], [0.4, 0.5]] }],
    }
    expect(parseDrawing(v1)).toEqual({
      kind: "shapes",
      v: 2,
      items: [{ tool: "pen", color: RED, width: W, points: [[0.1, 0.2], [0.4, 0.5]] }],
    })
  })

  it("drops malformed v1 strokes and returns null when nothing is left", () => {
    expect(parseDrawing({ kind: "freehand", v: 1, strokes: [{ color: RED, width: W, points: [[0.1]] }] })).toBeNull()
    expect(parseDrawing({ kind: "freehand", v: 1, strokes: "nope" })).toBeNull()
  })

  it("ignores annotations it does not know (another client's format, null, a string)", () => {
    expect(parseDrawing(null)).toBeNull()
    expect(parseDrawing("x")).toBeNull()
    expect(parseDrawing({ shapes: [{ type: "rect" }] })).toBeNull()
  })
})

describe("parseDrawing / toAnnotation — v2 shapes", () => {
  const shapes: DrawingShape[] = [
    { tool: "pen", color: RED, width: W, points: [[0.1, 0.1], [0.2, 0.3]] },
    { tool: "line", color: "#22c55e", width: W, from: [0.1, 0.9], to: [0.9, 0.9] },
    { tool: "arrow", color: "#facc15", width: W, from: [0.5, 0.5], to: [0.8, 0.2] },
    { tool: "rect", color: "#ffffff", width: W, x: 0.1, y: 0.2, w: 0.3, h: 0.25 },
  ]

  it("writes v2 and reads it back unchanged (a round trip through the API's JSON)", () => {
    const saved = JSON.parse(JSON.stringify(toAnnotation(shapes)))
    expect(saved.kind).toBe("shapes")
    expect(saved.v).toBe(2)
    expect(parseDrawing(saved)?.items).toEqual(shapes)
  })

  it("keeps the good shapes of a partly broken v2 annotation", () => {
    const parsed = parseDrawing({
      kind: "shapes",
      v: 2,
      items: [shapes[3], { tool: "circle", color: RED, width: W }, { tool: "line", color: RED, width: W, from: [0, 0] }],
    })
    expect(parsed?.items).toEqual([shapes[3]])
  })

  it("stores coordinates as fractions of the picture — the same at any player size", () => {
    // A drag across the middle of a 320×180 player and of a 1920×1080 one gives the same shape.
    const small = shapeFromDrag("rect", RED, W, [80 / 320, 45 / 180], [240 / 320, 135 / 180])
    const large = shapeFromDrag("rect", RED, W, [480 / 1920, 270 / 1080], [1440 / 1920, 810 / 1080])
    expect(small).toEqual(large)
    expect(small).toEqual({ tool: "rect", color: RED, width: W, x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  })
})

describe("shapeFromDrag", () => {
  it("normalises a rectangle dragged up and to the left", () => {
    expect(shapeFromDrag("rect", RED, W, [0.6, 0.7], [0.2, 0.3])).toEqual({
      tool: "rect",
      color: RED,
      width: W,
      x: 0.2,
      y: 0.3,
      w: 0.4,
      h: 0.4,
    })
  })

  it("keeps an arrow's direction (its head points at the end of the drag)", () => {
    expect(shapeFromDrag("arrow", RED, W, [0.8, 0.2], [0.1, 0.9])).toMatchObject({ from: [0.8, 0.2], to: [0.1, 0.9] })
  })

  it("clamps into the picture — a drag ending in the letterbox stops at the edge", () => {
    expect(shapeFromDrag("line", RED, W, [0.5, 0.5], [1.4, -0.2])).toMatchObject({ to: [1, 0] })
  })

  it("a click without a drag is a pen dot, but no line, arrow or rectangle", () => {
    expect(isMeaningfulShape(shapeFromDrag("pen", RED, W, [0.5, 0.5], [0.5, 0.5]))).toBe(true)
    for (const tool of ["line", "arrow", "rect"] as const) {
      expect(isMeaningfulShape(shapeFromDrag(tool, RED, W, [0.5, 0.5], [0.5, 0.5]))).toBe(false)
    }
    expect(isMeaningfulShape(shapeFromDrag("rect", RED, W, [0.1, 0.1], [0.3, 0.3]))).toBe(true)
  })
})

describe("draft Undo / Redo", () => {
  const a = shapeFromDrag("line", RED, W, [0, 0], [0.5, 0.5])
  const b = shapeFromDrag("rect", RED, W, [0.1, 0.1], [0.3, 0.3])
  const c = shapeFromDrag("arrow", RED, W, [0.9, 0.9], [0.5, 0.5])
  const empty: DrawingDraft = { shapes: [], redo: [] }

  it("undoes the last shape and redoes it", () => {
    let d = addShape(addShape(empty, a), b)
    d = undoShape(d)
    expect(d).toEqual({ shapes: [a], redo: [b] })
    d = redoShape(d)
    expect(d).toEqual({ shapes: [a, b], redo: [] })
  })

  it("redoes in the right order after several undos", () => {
    let d = addShape(addShape(addShape(empty, a), b), c)
    d = undoShape(undoShape(d))
    expect(d.shapes).toEqual([a])
    d = redoShape(d)
    expect(d.shapes).toEqual([a, b])
    d = redoShape(d)
    expect(d.shapes).toEqual([a, b, c])
  })

  it("a new shape after an undo clears what Redo could bring back", () => {
    const d = addShape(undoShape(addShape(addShape(empty, a), b)), c)
    expect(d).toEqual({ shapes: [a, c], redo: [] })
    expect(redoShape(d)).toBe(d)
  })

  it("undo and redo with nothing to act on change nothing", () => {
    expect(undoShape(empty)).toBe(empty)
    expect(redoShape(empty)).toBe(empty)
  })
})

describe("size cap", () => {
  it("counts pen points and two points for every other shape", () => {
    const longPen: DrawingShape = {
      tool: "pen",
      color: RED,
      width: W,
      points: Array.from({ length: 2999 }, (_, i) => [i / 3000, 0.5] as [number, number]),
    }
    expect(drawingTooLarge([longPen])).toBe(false)
    expect(drawingTooLarge([longPen, shapeFromDrag("line", RED, W, [0, 0], [1, 1])])).toBe(true)
  })
})
