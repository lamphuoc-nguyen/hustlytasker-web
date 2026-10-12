import type { Metadata } from "next"

import ContactUnsubscribeView from "@/components/review-share/contact-unsubscribe-view"

/**
 * Target of the unsubscribe link in client emails sent to an agency's contacts (`/r/contact-unsubscribe?token=…`, built
 * by the backend's ClientContactLinks). The token rides in the URL here, so don't leak it onward through the Referer
 * header.
 */
export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function ContactUnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>
}) {
  const { token } = await searchParams
  return <ContactUnsubscribeView token={typeof token === "string" && token ? token : null} />
}
