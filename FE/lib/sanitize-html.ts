import DOMPurify from "dompurify"

// Plain `dompurify`, not `isomorphic-dompurify`: the isomorphic build loads
// jsdom on the server, which cost minutes of dev compile on every route that
// reaches this file. Everything sanitized here is fetched client-side, so on
// the server there's nothing to clean — but DOMPurify without a DOM returns
// its input untouched, so fail closed and render nothing there instead.
function sanitize(html: string, config: Parameters<typeof DOMPurify.sanitize>[1]): string {
  if (!DOMPurify.isSupported) return ""
  return DOMPurify.sanitize(html, config) as string
}

/**
 * Sanitizes rich-text HTML produced by the task-notes editor (see
 * `NotesEditor`) before it's stored, sent to the backend, or rendered via
 * `dangerouslySetInnerHTML`. Restricted to the tags/attributes the editor's
 * own toolbar can produce — blocks `javascript:`/`data:` links and any
 * injected `<script>`/event-handler payload.
 */
/**
 * An HQ item's document: the notes allowlist plus the checklist markup the editor writes —
 * `<ul data-checklist>` with `<li data-checked="true">` for a ticked line. Nothing else gets through.
 */
export function sanitizeDocumentHtml(html: string): string {
  return sanitize(html, {
    ALLOWED_TAGS: ["b", "strong", "i", "em", "u", "s", "strike", "h2", "ul", "ol", "li", "a", "br", "div", "span", "p"],
    ALLOWED_ATTR: ["href", "data-checklist", "data-checked"],
    ALLOW_DATA_ATTR: false,
  })
}

export function sanitizeNotesHtml(html: string): string {
  return sanitize(html, {
    ALLOWED_TAGS: [
      "b",
      "strong",
      "i",
      "em",
      "u",
      "s",
      "strike",
      "h2",
      "ul",
      "ol",
      "li",
      "a",
      "br",
      "div",
      "span",
      "p",
    ],
    ALLOWED_ATTR: ["href"],
  })
}
