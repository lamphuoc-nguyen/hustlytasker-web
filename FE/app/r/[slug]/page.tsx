import type { Metadata } from "next"

import GuestReviewView from "@/components/review-share/guest-review-view"

/**
 * The link "Approve & send to client" hands out (`{clientPortalBaseUrl}/r/{slug}`), also used by review
 * notification emails. Same stance as the client portal: a capability for one client, never search-indexed.
 */
export const metadata: Metadata = {
  title: "Review",
  robots: { index: false, follow: false },
}

export default async function GuestReviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <GuestReviewView slug={slug} />
}
