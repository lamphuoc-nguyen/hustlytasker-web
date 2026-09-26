"use client"

import { useEffect, useState, type RefObject } from "react"

import { addPoint, type DrawingStroke } from "@/lib/review-drawing"

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Sits exactly over the video's picture (not the black box around it) — or a PDF page's canvas (VX-E07) — so a
 * drawing's 0..1 points land on the same spot of the frame or page at any size. Shows `strokes`; while `editable`, dragging adds a stroke in `color`.
 */
export default function DrawingOverlay({
  videoRef,
  strokes,
  editable = false,
  color,
  strokeWidth,
  onStrokesChange,
}: {
  videoRef: RefObject<HTMLElement | null>
  strokes: DrawingStroke[]
  editable?: boolean
  color?: string
  strokeWidth?: number
  onStrokesChange?: (strokes: DrawingStroke[]) => void
}) {
  const [rect, setRect] = useState<Rect | null>(null)
  const [live, setLive] = useState<DrawingStroke | null>(null)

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

  const shown = live ? [...strokes, live] : strokes

  return (
    <svg
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      className={editable ? "absolute z-10 cursor-crosshair touch-none" : "pointer-events-none absolute z-10"}
      aria-hidden={!editable}
      aria-label={editable ? "Drawing area — drag to draw on the frame" : undefined}
      onPointerDown={
        editable
          ? (e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              setLive({ color: color ?? "#ef4444", width: strokeWidth ?? 0.006, points: [pointFrom(e)] })
            }
          : undefined
      }
      onPointerMove={editable && live ? (e) => setLive({ ...live, points: addPoint(live.points, pointFrom(e)) }) : undefined}
      onPointerUp={
        editable && live
          ? () => {
              // A click without a drag still leaves a dot — two identical points draw as a round cap.
              const stroke = live.points.length === 1 ? { ...live, points: [live.points[0], live.points[0]] } : live
              setLive(null)
              onStrokesChange?.([...strokes, stroke as DrawingStroke])
            }
          : undefined
      }
    >
      {shown.map((stroke, i) => (
        <polyline
          key={i}
          points={stroke.points.map(([x, y]) => `${x},${y}`).join(" ")}
          fill="none"
          stroke={stroke.color}
          strokeWidth={stroke.width * rect.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}
