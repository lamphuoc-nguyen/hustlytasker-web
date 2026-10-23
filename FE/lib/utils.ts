import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * The type roles from app/globals.css (`--text-page`, `--text-section`, `--text-body`, `--text-meta`). They are font
 * sizes (each with its line height and weight), so tailwind-merge must file `text-<role>` with `text-sm`/`text-xs`.
 * With its default config it reads an unknown `text-*` as a colour, which made `cn("text-meta text-muted-foreground")`
 * drop the role.
 */
export const TYPE_ROLES = ["page", "section", "body", "meta"] as const

const twMerge = extendTailwindMerge({
  extend: { theme: { text: [...TYPE_ROLES] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const

/** Avatar-fallback initials: first letter of the first two words, or the first two characters of a single word/id. */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}
