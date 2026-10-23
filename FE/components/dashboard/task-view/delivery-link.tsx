import { ExternalLink, Link2 } from "lucide-react"

import { cn } from "@/lib/utils"

/** Neutral row; the address reads as a link (primary-ink). Pinned by lib/task-status.contrast.test.ts. */
export const DELIVERY_LINK_TONE = {
  container: "border-border bg-card",
  label: "text-muted-foreground",
  link: "text-primary-ink",
} as const

/**
 * Control, invisible and direction-changing characters (C0/C1 controls, soft hyphen, ALM, zero-width and bidi
 * marks/embeddings/overrides/isolates, word joiners, BOM). A decoded path keeps them escaped, so the address the row
 * shows can't be hidden, reordered or made to read as something else.
 */
function isInvisible(char: string): boolean {
  const code = char.codePointAt(0) ?? 0
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0xad ||
    code === 0x61c ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x206f) ||
    code === 0xfeff
  )
}

/**
 * The link to open (the parsed, normalised URL) and its short form "host/path" (no scheme, query, fragment or trailing
 * slash), or null unless it is an http(s) URL. Anything else — `javascript:`, `mailto:`, a bare word — never renders.
 * The host stays as the URL parser gives it (punycode for an internationalised name); the path is decoded for reading,
 * except for invisible characters, which stay escaped.
 */
export function parseDeliveryLink(url: string | null | undefined): { href: string; display: string } | null {
  if (!url) return null
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return null
  }
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.host) return null
  let path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "")
  try {
    path = Array.from(decodeURI(path), (char) => (isInvisible(char) ? encodeURIComponent(char) : char)).join("")
  } catch {
    // A malformed escape: show the path as it came.
  }
  return { href: parsed.href, display: `${parsed.host}${path}` }
}

export interface DeliveryLinkProps {
  /** The task's `productLink`. Nothing renders unless it is an http(s) URL. */
  url: string | null | undefined
  className?: string
}

/**
 * D11 · The link saved on a task that has no uploaded version, shown neutrally as "Delivery link" (never as the
 * editor's submission — who saved it isn't known). Where it shows is decided by lib/next-step.ts `deliveryLinkShown`;
 * this only draws it.
 */
export function DeliveryLink({ url, className }: DeliveryLinkProps) {
  const link = parseDeliveryLink(url)
  if (!link) return null
  return (
    <div
      data-slot="delivery-link"
      className={cn(
        "flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2",
        DELIVERY_LINK_TONE.container,
        className
      )}
    >
      <Link2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-xs font-medium", DELIVERY_LINK_TONE.label)}>Delivery link</span>
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
            DELIVERY_LINK_TONE.link
          )}
        >
          <span className="min-w-0 truncate">{link.display}</span>
          {/* A whitespace-only text node isn't laid out in a flex row, but keeps the name "… (opens in a new tab)". */}
          {" "}
          <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
    </div>
  )
}

export default DeliveryLink
