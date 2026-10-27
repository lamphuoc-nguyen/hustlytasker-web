import DOMPurify from "dompurify"

/** The only inline style rich text keeps: a block's alignment, from the editor's Align buttons (or a paste). */
const TEXT_ALIGN = /(?:^|;)\s*text-align\s*:\s*(left|center|right|justify)\s*(?:!important\s*)?(?:;|$)/i
const ALIGNABLE = new Set(["P", "DIV", "H2", "LI", "UL", "OL"])

function alignmentOf(node: Element, style: string | null): string | null {
  if (!ALIGNABLE.has(node.nodeName) || !style) return null
  return TEXT_ALIGN.exec(style)?.[1]?.toLowerCase() ?? null
}

let hooksInstalled = false

/**
 * Hooks shared by both allowlists below (this module is DOMPurify's only user):
 * - `style` survives only as `text-align: left|center|right|justify` on a block — every other declaration, and
 *   any style on an inline element, is dropped. A legacy `align="center"` (some browsers' justify commands) becomes
 *   that same style.
 * - Every link opens in a new tab without handing the opener over: `target="_blank" rel="noopener noreferrer"` is
 *   forced here, after the attribute filter, so neither attribute is allowlisted and nothing user-supplied reaches
 *   them. Re-sanitizing stored HTML is idempotent (the incoming pair is dropped, the same pair added back).
 */
function installHooks() {
  if (hooksInstalled) return
  hooksInstalled = true
  DOMPurify.addHook("beforeSanitizeAttributes", (node) => {
    if (!(node instanceof Element) || !node.hasAttribute("align")) return
    const align = node.getAttribute("align")?.trim().toLowerCase()
    if (align && !node.hasAttribute("style") && /^(left|center|right|justify)$/.test(align)) {
      node.setAttribute("style", `text-align: ${align}`)
    }
  })
  DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
    if (data.attrName !== "style") return
    const align = alignmentOf(node, data.attrValue)
    if (align) data.attrValue = `text-align: ${align};`
    else data.keepAttr = false
  })
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.nodeName !== "A") return
    if ((node as Element).hasAttribute("href")) {
      ;(node as Element).setAttribute("target", "_blank")
      ;(node as Element).setAttribute("rel", "noopener noreferrer")
    } else {
      ;(node as Element).removeAttribute("target")
      ;(node as Element).removeAttribute("rel")
    }
  })
}

// Plain `dompurify`, not `isomorphic-dompurify`: the isomorphic build loads
// jsdom on the server, which cost minutes of dev compile on every route that
// reaches this file. Everything sanitized here is fetched client-side, so on
// the server there's nothing to clean — but DOMPurify without a DOM returns
// its input untouched, so fail closed and render nothing there instead.
function sanitize(html: string, config: Parameters<typeof DOMPurify.sanitize>[1]): string {
  if (!DOMPurify.isSupported) return ""
  installHooks()
  return DOMPurify.sanitize(html, config) as string
}

const RICH_TAGS = ["b", "strong", "i", "em", "u", "s", "strike", "h2", "ul", "ol", "li", "a", "br", "div", "span", "p"]

/**
 * An HQ item's document: the notes allowlist plus the checklist markup the editor writes —
 * `<ul data-checklist>` with `<li data-checked="true">` for a ticked line. Nothing else gets through.
 */
export function sanitizeDocumentHtml(html: string): string {
  return sanitize(html, {
    ALLOWED_TAGS: RICH_TAGS,
    ALLOWED_ATTR: ["href", "style", "data-checklist", "data-checked"],
    ALLOW_DATA_ATTR: false,
  })
}

/**
 * Sanitizes rich-text HTML produced by the task-notes editor (see
 * `NotesEditor`) before it's stored, sent to the backend, or rendered via
 * `dangerouslySetInnerHTML`. Restricted to the tags/attributes the editor's
 * own toolbar can produce — blocks `javascript:`/`data:` links and any
 * injected `<script>`/event-handler payload. `style` is kept only as a block's
 * `text-align` (see the hooks above).
 */
export function sanitizeNotesHtml(html: string): string {
  return sanitize(html, {
    ALLOWED_TAGS: RICH_TAGS,
    ALLOWED_ATTR: ["href", "style"],
  })
}
