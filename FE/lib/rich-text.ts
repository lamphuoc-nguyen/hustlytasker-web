/**
 * Plain-text views of the rich text NotesEditor writes (task notes, briefs, documents), and the clean-up a paste
 * gets before the editor's sanitizer sees it.
 */

/** Elements that start their own line when the HTML is read as text. */
const BLOCKS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DIV", "DL", "DT", "FIGCAPTION", "FIGURE", "FOOTER", "H1", "H2",
  "H3", "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "TR", "UL",
])

const BASIC_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " }

export interface PlainTextOptions {
  /** One line (list cells, card previews): every break becomes a space. Default false. */
  singleLine?: boolean
  /** Write a link as `text (url)` when its text isn't the address already. Default false. */
  linkUrls?: boolean
}

/**
 * The text of an HTML fragment, with a line break at every block boundary and `<br>` (so `<p>a</p><p>b</p>` reads
 * "a\nb", not "ab") and entities decoded (`&amp;` → `&`, `&nbsp;` → a space). List items get a "• ", "1. " or
 * checklist "[ ] "/"[x] " prefix unless `singleLine`.
 */
export function htmlToPlainText(html: string | null | undefined, options: PlainTextOptions = {}): string {
  if (!html) return ""
  const { singleLine = false, linkUrls = false } = options
  if (typeof DOMParser === "undefined") {
    // No DOM (server render): a rough pass is enough for a preview the client replaces on hydration.
    const text = html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?(p|div|h\d|li|ul|ol|tr|blockquote|pre)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, name: string) => BASIC_ENTITIES[name])
    return tidy(text, singleLine)
  }

  const doc = new DOMParser().parseFromString(html, "text/html")
  doc.querySelectorAll("script, style, template").forEach((node) => node.remove())
  let out = ""
  const lineBreak = () => {
    if (out && !out.endsWith("\n")) out += "\n"
  }
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.nodeValue ?? "").replace(/\s+/g, " ")
      return
    }
    if (!(node instanceof Element)) return
    const tag = node.tagName
    if (tag === "BR") {
      out += "\n"
      return
    }
    const block = BLOCKS.has(tag)
    if (block) lineBreak()
    if (tag === "LI" && !singleLine) out += listMarker(node)
    node.childNodes.forEach(visit)
    if (tag === "A" && linkUrls) {
      const href = node.getAttribute("href")?.trim()
      const text = node.textContent?.trim()
      if (href && href !== text && !/^javascript:/i.test(href)) out += text ? ` (${href})` : href
    }
    if (block) lineBreak()
  }
  visit(doc.body)
  return tidy(out, singleLine)
}

function listMarker(li: Element): string {
  const list = li.parentElement
  if (list?.hasAttribute("data-checklist")) return li.getAttribute("data-checked") === "true" ? "[x] " : "[ ] "
  if (list?.tagName === "OL") return `${Array.from(list.children).filter((child) => child.tagName === "LI").indexOf(li) + 1}. `
  return "• "
}

function tidy(text: string, singleLine: boolean): string {
  if (singleLine) return text.replace(/\s+/g, " ").trim()
  return text
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** True when the HTML has no visible text (an emptied editor still leaves `<br>`/`<div>` behind). */
export function isBlankHtml(html: string | null | undefined): boolean {
  return htmlToPlainText(html, { singleLine: true }) === ""
}

/**
 * Copies rich text so a paste keeps its formatting where the target understands HTML (Docs, mail) and reads cleanly
 * where it doesn't: `text/html` (already sanitized by the caller) plus `text/plain` with a line per block and links
 * as "text (url)". Browsers without `ClipboardItem` get the plain text only.
 */
export async function copyRichText(sanitizedHtml: string): Promise<void> {
  const plain = htmlToPlainText(sanitizedHtml, { linkUrls: true })
  const clipboard = navigator.clipboard
  if (typeof ClipboardItem !== "undefined" && typeof clipboard?.write === "function") {
    await clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([sanitizedHtml], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ])
    return
  }
  await clipboard.writeText(plain)
}

const BOLD_WEIGHT = /font-weight\s*:\s*(bold|bolder|[6-9]00)\b/i
const NORMAL_WEIGHT = /font-weight\s*:\s*(normal|lighter|[1-5]00)\b/i
const ITALIC = /font-style\s*:\s*(italic|oblique)\b/i
const UNDERLINE = /text-decoration(?:-line)?\s*:[^;]*\bunderline\b/i
const STRIKE = /text-decoration(?:-line)?\s*:[^;]*\bline-through\b/i

/**
 * Turns the formatting a pasted page carries in inline styles into the tags the editor keeps — before sanitizing,
 * which drops those styles. Google Docs is the main case: it wraps the whole paste in
 * `<b style="font-weight:normal" id="docs-internal-guid-…">` (which would bold everything once the style is gone) and
 * writes bold/italic/underline/strike as `<span style>`. Headings other than h2 become h2 (the only one kept).
 */
export function normalizePastedHtml(html: string): string {
  if (!html || typeof DOMParser === "undefined") return html
  const doc = new DOMParser().parseFromString(html, "text/html")
  const unwrap = (el: Element) => el.replaceWith(...Array.from(el.childNodes))

  // A bold wrapper styled back to normal weight (Docs' guid wrapper) isn't bold.
  doc.body.querySelectorAll("b, strong").forEach((el) => {
    if (el.id.startsWith("docs-internal-guid") || NORMAL_WEIGHT.test(el.getAttribute("style") ?? "")) unwrap(el)
  })

  doc.body.querySelectorAll("span[style]").forEach((span) => {
    const style = span.getAttribute("style") ?? ""
    const tags = [
      BOLD_WEIGHT.test(style) && "b",
      ITALIC.test(style) && "i",
      UNDERLINE.test(style) && "u",
      STRIKE.test(style) && "s",
    ].filter((tag): tag is string => Boolean(tag))
    if (tags.length === 0) return
    // Wrap the span's content innermost-last: <b><i>…</i></b>.
    let inner: Element | null = null
    let outer: Element | null = null
    for (const tag of tags) {
      const el = doc.createElement(tag)
      if (inner) inner.appendChild(el)
      else outer = el
      inner = el
    }
    inner!.append(...Array.from(span.childNodes))
    span.appendChild(outer!)
  })

  doc.body.querySelectorAll("h1, h3, h4, h5, h6").forEach((heading) => {
    const h2 = doc.createElement("h2")
    const style = heading.getAttribute("style")
    if (style) h2.setAttribute("style", style)
    h2.append(...Array.from(heading.childNodes))
    heading.replaceWith(h2)
  })

  return doc.body.innerHTML
}

/** Plain text pasted into the editor: escaped (a "<" is a character, not a tag), with its line breaks kept. */
export function plainTextToHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "<br>")
}
