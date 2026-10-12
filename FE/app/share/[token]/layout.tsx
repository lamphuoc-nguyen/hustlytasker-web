import type { Metadata } from "next"

import { PortalProvider } from "@/lib/hooks/use-portal"
import PortalShell from "@/components/portal/portal-shell"

/**
 * A share link is a capability handed to one client — it should never turn up
 * in a search result. `noindex, nofollow` is the cheap half of that; the
 * backend's uniform 404 on a bad token is the half that actually matters.
 */
export const metadata: Metadata = {
  title: "Client portal",
  robots: { index: false, follow: false },
}

export default async function PortalLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ token: string }>
}) {
  const { token } = await params

  return (
    <PortalProvider token={token}>
      <PortalShell>{children}</PortalShell>
    </PortalProvider>
  )
}
