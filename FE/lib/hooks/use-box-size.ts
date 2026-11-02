"use client"

import { useEffect, useState, type RefObject } from "react"

export interface BoxSize {
  width: number
  height: number
}

/** An element's inner size, re-measured whenever it changes (a side panel collapsing or being dragged, the window). */
export function useBoxSize(ref: RefObject<HTMLElement | null>): BoxSize {
  const [size, setSize] = useState<BoxSize>({ width: 0, height: 0 })
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    // A ResizeObserver reports the starting size on its own right after observe().
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}
