"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

// A wide margin on every side (a board also scrolls sideways), so ordinary scrolling reaches rows that are already drawn.
const NEAR = "1000px"

type Seen = (entry: IntersectionObserverEntry) => void

const watchers = new WeakMap<Element, Seen>()
let observer: IntersectionObserver | null = null

/** One observer for every row: a list of thousands must not cost thousands of observers. */
function watch(element: Element, seen: Seen) {
  // `scrollMargin` does for a scrolling board column what `rootMargin` does for the page. A browser without it simply
  // draws a card as it enters the column.
  observer ??= new IntersectionObserver(entries => entries.forEach(entry => watchers.get(entry.target)?.(entry)),
    { rootMargin: NEAR, scrollMargin: NEAR } as IntersectionObserverInit)
  const shared = observer
  watchers.set(element, seen)
  shared.observe(element)
  return () => {
    shared.unobserve(element)
    watchers.delete(element)
  }
}

/**
 * Draws `children` only near the viewport, keeping their height in place otherwise, so a long list costs what is on
 * screen. Whatever holds the focus stays drawn: an open rename or cell keeps its text however far away it is scrolled.
 * `estimate` is the height in pixels until the content has been measured. Without IntersectionObserver the children are
 * simply drawn.
 */
export default function OnScreen({ estimate, children }: { estimate: number; children: ReactNode }) {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined")
  const [height, setHeight] = useState(estimate)
  const box = useRef<HTMLDivElement>(null)
  const focused = useRef(false)
  const away = useRef(false)
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === "undefined") return
    return watch(box.current, entry => {
      away.current = !entry.isIntersecting
      if (entry.isIntersecting) return setNear(true)
      if (focused.current) return
      // A hidden list measures 0, which would stack every row in one spot when it shows.
      if (entry.boundingClientRect.height > 0) setHeight(entry.boundingClientRect.height)
      setNear(false)
    })
  }, [])
  return <div
    ref={box}
    style={near ? undefined : { height }}
    onFocus={() => { focused.current = true }}
    onBlur={event => {
      focused.current = false
      if (!away.current || event.currentTarget.contains(event.relatedTarget as Node | null)) return
      setHeight(event.currentTarget.getBoundingClientRect().height)
      setNear(false)
    }}
  >
    {near && children}
  </div>
}
