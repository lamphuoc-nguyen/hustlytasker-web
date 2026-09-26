import type { Metadata } from "next"

import GuestUnsubscribeView from "@/components/review-share/guest-unsubscribe-view"

/**
 * Target of the unsubscribe link in review notification emails (`/r/unsubscribe?token=…`). The token rides in
 * the URL here, so don't leak it onward through the Referer header.
 */
export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function GuestUnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  return <GuestUnsubscribeView token={typeof token === "string" && token ? token : null} />
}
