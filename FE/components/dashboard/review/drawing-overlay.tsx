"use client"

import { useEffect, useState, type RefObject } from "react"

import {
  DRAWING_STROKE_WIDTH,
  addPoint,
  isMeaningfulShape,
  shapeFromDrag,
  type DrawingShape,
  type DrawingTool,
} from "@/lib/review-drawing"

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Sits exactly over the video's picture (not the black box around it) — or a PDF page's canvas (VX-E07) — so a
 * drawing's 0..1 coordinates land on the same spot of the frame or page at any size. Shows `shapes`; while `editable`,
 * dragging makes one new shape with `tool` in `color` and hands it to `onShapeAdd` (the parent keeps the Undo/Redo
 * history). Rendered in the box's own pixels, so arrowheads and line widths keep their proportions on any aspect ratio.
 */
export default function DrawingOverlay({
  videoRef,
  shapes,
  editable = false,
  tool = "pen",
  color,
  strokeWidth,
  onShapeAdd,
}: {
  videoRef: RefObject<HTMLElement | null>
  shapes: DrawingShape[]
  editable?: boolean
  tool?: DrawingTool
  color?: string
  strokeWidth?: number
  onShapeAdd?: (shape: DrawingShape) => void
}) {
  const [rect, setRect] = useState<Rect | null>(null)
  const [live, setLive] = useState<{ shape: DrawingShape; start: [number, number] } | null>(null)

  // The <video> is sized by its own aspect ratio inside a flex box — track its box as the player resizes or loads.
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const measure = () =>
      setRect({ left: video.offsetLeft, top: video.offsetTop, width: video.offsetWidth, height: video.offsetHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(video)
    video.addEventListener("loadedmetadata", measure)
    return () => {
      observer.disconnect()
      video.removeEventListener("loadedmetadata", measure)
    }
  }, [videoRef])

  if (!rect || rect.width === 0) return null

  function pointFrom(e: React.PointerEvent<SVGSVGElement>): [number, number] {
    const box = e.currentTarget.getBoundingClientRect()
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
  }

  const penColor = color ?? "#ef4444"
  const penWidth = strokeWidth ?? DRAWING_STROKE_WIDTH
  const shown = live ? [...shapes, live.shape] : shapes

  return (
    <svg
      viewBox={`0 0 ${rect.width} ${rect.height}`}
      preserveAspectRatio="none"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      className={editable ? "absolute z-10 cursor-crosshair touch-none" : "pointer-events-none absolute z-10"}
      aria-hidden={!editable}
      aria-label={editable ? "Drawing area — drag to draw on the frame" : undefined}
      data-testid="drawing-overlay"
      onPointerDown={
        editable
          ? (e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const start = pointFrom(e)
              setLive({ start, shape: shapeFromDrag(tool, penColor, penWidth, start, start) })
            }
          : undefined
      }
      onPointerMove={
        editable && live
          ? (e) => {
              const point = pointFrom(e)
              const shape =
                live.shape.tool === "pen"
                  ? { ...live.shape, points: addPoint(live.shape.points, point) }
                  : shapeFromDrag(live.shape.tool, live.shape.color, live.shape.width, live.start, point)
              setLive({ ...live, shape })
            }
          : undefined
      }
      onPointerUp={
        editable && live
          ? () => {
              const shape = live.shape
              setLive(null)
              // A pen click leaves a dot (two identical points draw as a round cap); a click with another tool, nothing.
              if (isMeaningfulShape(shape)) onShapeAdd?.(shape)
            }
          : undefined
      }
      onPointerCancel={editable ? () => setLive(null) : undefined}
    >
      {shown.map((shape, i) => (
        <ShapeView key={i} shape={shape} width={rect.width} height={rect.height} />
      ))}
    </svg>
  )
}

/** One shape in the overlay's pixel space. Exported for the read-only thumbnails that reuse it. */
export function ShapeView({ shape, width, height }: { shape: DrawingShape; width: number; height: number }) {
  const stroke = Math.max(shape.width * width, 1.5)
  const common = {
    fill: "none",
    stroke: shape.color,
    strokeWidth: stroke,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  }
  if (shape.tool === "pen") {
    const points = shape.points.length === 1 ? [shape.points[0], shape.points[0]] : shape.points
    return <polyline points={points.map(([x, y]) => `${x * width},${y * height}`).join(" ")} {...common} />
  }
  if (shape.tool === "rect") {
    return <rect x={shape.x * width} y={shape.y * height} width={shape.w * width} height={shape.h * height} {...common} />
  }
  const x1 = shape.from[0] * width
  const y1 = shape.from[1] * height
  const x2 = shape.to[0] * width
  const y2 = shape.to[1] * height
  if (shape.tool === "line") return <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
  // Arrow: the head points at `to`, sized from the line width so it reads at any player size.
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const head = Math.max(10, stroke * 4)
  const spread = Math.PI / 7
  const left = [x2 - head * Math.cos(angle - spread), y2 - head * Math.sin(angle - spread)]
  const right = [x2 - head * Math.cos(angle + spread), y2 - head * Math.sin(angle + spread)]
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
      <polyline points={`${left[0]},${left[1]} ${x2},${y2} ${right[0]},${right[1]}`} {...common} />
    </g>
  )
}
