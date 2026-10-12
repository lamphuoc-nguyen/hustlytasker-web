import type { Metadata } from "next"

import ClientInviteLandingView from "@/components/review-share/client-invite-landing-view"

/**
 * A client contact's personal review link (`{clientPortalBaseUrl}/r/i/{token}`), sent by email, WhatsApp or Slack when
 * the agency invites them from Share → Invite client. The token is a credential in the URL: never indexed, and never
 * passed onward in the Referer header.
 */
export const metadata: Metadata = {
  title: "Review",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

export default async function ClientInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <ClientInviteLandingView token={token} />
}
