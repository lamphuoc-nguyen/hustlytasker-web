import type { Metadata } from "next"

import PortalNotifyUnsubscribeView from "@/components/portal/portal-notify-unsubscribe-view"

/**
 * Unsubscribe from client-portal update emails (`/share/notify/unsubscribe?token=…`). A static segment, so it wins
 * over `/share/[token]`. The token rides in the URL, so don't leak it onward through the Referer header.
 */
export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function PortalNotifyUnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  return <PortalNotifyUnsubscribeView token={typeof token === "string" && token ? token : null} />
}
