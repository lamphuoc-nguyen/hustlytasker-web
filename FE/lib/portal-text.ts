/**
 * Text the API HTML-escapes on write (`PortalTextSanitizer.sanitizeClientText`, Spring's
 * `HtmlUtils.htmlEscape(…, "UTF-8")`): a client request's title/video list/type/links/script/notes and decline note,
 * a portal "Request changes" feedback (`clientFeedback`), and task comment bodies. Stored as `&amp;`, `&lt;`, `&gt;`,
 * `&quot;`, `&#39;`, they'd show literally — React escapes text again, so decoding these five for display is safe.
 * Display (and edit drafts) only: never feed the result to `dangerouslySetInnerHTML`.
 */
export function decodePortalText<T extends string | null | undefined>(value: T): T {
  if (!value || !value.includes("&")) return value
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    // Last, so "&amp;lt;" (a typed "&lt;") comes back as "&lt;", not "<".
    .replace(/&amp;/g, "&") as T
}
