import Image from "next/image"

import { cn } from "@/lib/utils"

/** The product's name wherever the UI says it. */
export const PRODUCT_NAME = "HustlyTasker"
/** The lowercase wordmark with its trailing dot, shown where the old "velox." wordmark was (same font and style). */
export const PRODUCT_WORDMARK = "hustlytasker."

/** public/brand/hustlytasker-logo.png — the trimmed "HT" monogram (transparent, wider than tall). */
const LOGO_SRC = "/brand/hustlytasker-logo.png"
const LOGO_WIDTH = 512
const LOGO_HEIGHT = 305

/**
 * The HustlyTasker logo mark, `height` px tall with its own aspect ratio. Lime on transparent, so it reads on both
 * the light and the dark theme. Pass `decorative` when a link or label next to it already names the product.
 * Never use it for an agency's own logo — that comes from the workspace's portal appearance.
 */
export function ProductLogo({
  height = 24,
  className,
  decorative = false,
}: {
  height?: number
  className?: string
  decorative?: boolean
}) {
  const width = Math.round((height * LOGO_WIDTH) / LOGO_HEIGHT)
  return (
    <Image
      src={LOGO_SRC}
      alt={decorative ? "" : PRODUCT_NAME}
      aria-hidden={decorative || undefined}
      width={width}
      height={height}
      draggable={false}
      className={cn("shrink-0 select-none", className)}
      style={{ width, height }}
    />
  )
}
