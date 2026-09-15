import DOMPurify from "isomorphic-dompurify"

/**
 * Sanitizes rich-text HTML produced by the task-notes editor (see
 * `NotesEditor`) before it's stored, sent to the backend, or rendered via
 * `dangerouslySetInnerHTML`. Restricted to the tags/attributes the editor's
 * own toolbar can produce — blocks `javascript:`/`data:` links and any
 * injected `<script>`/event-handler payload.
 */
export function sanitizeNotesHtml(html: string): string {
  return DOMPurify.sanitize(html, {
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
