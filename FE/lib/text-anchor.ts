/**
 * VX-E04 — anchoring a note to the words it is about, not to "the second paragraph". A text-quote selector (as in the
 * W3C Web Annotation model): the quoted text, a little of the text either side to tell repeats apart, and the offset
 * as a tie-breaker. Offsets count characters of the element's text nodes joined as they are (no separators added), so
 * the same element always measures the same way — capturing and finding agree.
 */

export interface TextQuote {
  quote: string
  prefix: string
  suffix: string
  start: number
}

const CONTEXT = 32

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text)
  return nodes
}

export function plainText(root: Node): string {
  return textNodes(root)
    .map((n) => n.data)
    .join("")
}

/** Character offset of a (container, offset) boundary inside `root`, or -1 when it isn't inside. */
function offsetOf(root: Node, container: Node, offset: number): number {
  if (!root.contains(container)) return -1
  let total = 0
  if (container.nodeType === Node.TEXT_NODE) {
    for (const n of textNodes(root)) {
      if (n === container) return total + offset
      total += n.data.length
    }
    return -1
  }
  // An element boundary: count the text before its `offset`-th child.
  const probe = document.createRange()
  probe.setStart(root, 0)
  probe.setEnd(container, offset)
  return probe.toString().length
}

/** The selector for a selection inside `root`; null when it's empty or reaches outside. */
export function quoteFromRange(root: Node, range: Range): TextQuote | null {
  if (range.collapsed) return null
  const start = offsetOf(root, range.startContainer, range.startOffset)
  const end = offsetOf(root, range.endContainer, range.endOffset)
  if (start < 0 || end <= start) return null
  const text = plainText(root)
  const quote = text.slice(start, end)
  if (!quote.trim()) return null
  return {
    quote,
    prefix: text.slice(Math.max(0, start - CONTEXT), start),
    suffix: text.slice(end, end + CONTEXT),
    start,
  }
}

/** Length of the common suffix of `a` and `b`. */
function commonSuffix(a: string, b: string) {
  let i = 0
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++
  return i
}

function commonPrefix(a: string, b: string) {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

/**
 * Where the quote is in `text` now: every occurrence is scored by how much of its surrounding text still matches,
 * then by closeness to where it was. -1 when the quoted words are gone (edited away).
 */
export function findQuote(text: string, q: Pick<TextQuote, "quote"> & Partial<TextQuote>): number {
  if (!q.quote) return -1
  let best = -1
  let bestScore = -Infinity
  for (let at = text.indexOf(q.quote); at !== -1; at = text.indexOf(q.quote, at + 1)) {
    const before = text.slice(Math.max(0, at - CONTEXT), at)
    const after = text.slice(at + q.quote.length, at + q.quote.length + CONTEXT)
    const context = (q.prefix ? commonSuffix(before, q.prefix) : 0) + (q.suffix ? commonPrefix(after, q.suffix) : 0)
    const distance = q.start == null ? 0 : Math.abs(at - q.start)
    const score = context * 10_000 - distance
    if (score > bestScore) {
      bestScore = score
      best = at
    }
  }
  return best
}

/** A DOM range over characters [start, end) of `root`'s text. */
export function rangeFromOffsets(root: Node, start: number, end: number): Range | null {
  const range = document.createRange()
  let total = 0
  let startSet = false
  for (const n of textNodes(root)) {
    const next = total + n.data.length
    if (!startSet && start < next) {
      range.setStart(n, start - total)
      startSet = true
    }
    if (startSet && end <= next) {
      range.setEnd(n, end - total)
      return range
    }
    total = next
  }
  return null
}

/** The quote's range in `root` as it reads now, or null when the words are gone. */
export function locateQuote(root: Node, q: Pick<TextQuote, "quote"> & Partial<TextQuote>): Range | null {
  const at = findQuote(plainText(root), q)
  return at < 0 ? null : rangeFromOffsets(root, at, at + q.quote.length)
}

/* ---- highlights (CSS Custom Highlight API: marks text without touching the editor's DOM) ---- */

type HighlightRegistry = { set: (name: string, h: unknown) => void; delete: (name: string) => void }

function registry(): HighlightRegistry | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS
  const Ctor = (globalThis as { Highlight?: unknown }).Highlight
  return css?.highlights && Ctor ? css.highlights : null
}

/** Paints `ranges` under `name` (styled by `::highlight(name)`); a browser without the API simply shows no marks. */
export function paintHighlight(name: string, ranges: Range[]) {
  const reg = registry()
  if (!reg) return
  if (ranges.length === 0) {
    reg.delete(name)
    return
  }
  const Ctor = (globalThis as unknown as { Highlight: new (...r: Range[]) => unknown }).Highlight
  reg.set(name, new Ctor(...ranges))
}

export function clearHighlight(name: string) {
  registry()?.delete(name)
}
