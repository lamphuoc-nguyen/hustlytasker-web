"use client"

import { useMemo } from "react"

import { cn } from "@/lib/utils"
import { sanitizeDocumentHtml, sanitizeNotesHtml } from "@/lib/sanitize-html"

const SANITIZERS = { notes: sanitizeNotesHtml, document: sanitizeDocumentHtml } as const

/**
 * Read-only rich text (task notes, briefs, documents) styled the way NotesEditor shows it while writing: paragraphs
 * and line breaks, bold/italic/underline/strike, headings, bullet and numbered lists, alignment, checklists with
 * their ticks, and links underlined in the primary colour that open in a new tab. Always sanitizes what it renders —
 * `allow` picks the allowlist ("document" keeps checklists).
 */
export function RichTextView({
  html,
  allow = "notes",
  className,
  ref,
  ...props
}: Omit<React.ComponentProps<"div">, "children" | "dangerouslySetInnerHTML"> & {
  html: string | null | undefined
  allow?: keyof typeof SANITIZERS
}) {
  const clean = useMemo(() => SANITIZERS[allow](html ?? ""), [allow, html])
  return (
    <div
      ref={ref}
      data-slot="rich-text"
      data-readonly=""
      className={cn("rich-text rich-checklist min-w-0 break-words", className)}
      dangerouslySetInnerHTML={{ __html: clean }}
      {...props}
    />
  )
}
