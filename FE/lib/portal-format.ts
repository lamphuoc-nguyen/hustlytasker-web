/**
 * Formatting helpers shared by the portal's four sections.
 *
 * Timestamps arrive as Java `LocalDateTime` (`2026-08-27T10:15:30`) — no zone,
 * which `new Date()` reads as local time. That matches how the rest of the app
 * already treats these, so a deadline reads the same in the portal as it does
 * on the task board.
 */

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

export function formatPortalDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DATE_FORMATTER.format(date)
}

export function formatPortalDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : DATE_TIME_FORMATTER.format(date)
}

/**
 * Invoice amounts carry their own currency (the real invoices say "$45.00"
 * next to a "Change your CURRENCY ----> USD" line), so this never assumes one.
 * An unknown or missing code degrades to a plain number rather than silently
 * labelling the amount as dollars.
 */
export function formatPortalMoney(amount: number, currency: string | null | undefined): string {
  if (!currency) return amount.toFixed(2)
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

/** 1536 → "1.5 KB". Sizes can be absent on older versions. */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes < 0) return null
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}
