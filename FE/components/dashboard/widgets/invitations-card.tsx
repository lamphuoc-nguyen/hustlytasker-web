"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, Mail, X } from "lucide-react"

import { formatExpiry, formatRole } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { mockPendingInvitations } from "@/lib/mock/dashboard"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"

const WIDGET_INVITATION_COUNT = 4
// "Expanded" (board-widgets-panel.tsx) already reveals COMPACT..WIDGET rows
// via `@sm:` below once the widget is wide enough — raising the cap itself
// here means expanded actually surfaces more of the user's real invitations
// instead of just more room to show the same 4.
const WIDGET_INVITATION_COUNT_EXPANDED = 8
// See MembersCard for why this is a CSS-visibility split rather than a
// smaller `.slice()` — the extra rows are still rendered, just `hidden`
// until the card's own `@container` box is wide enough.
const COMPACT_INVITATION_COUNT = 2

export default function InvitationsCard({
  preset = "comfortable",
}: {
  // Optional, defaults to "comfortable" — falls back gracefully if ever
  // rendered standalone, outside the board widgets panel's preset concept.
  preset?: BoardWidgetSizePreset
}) {
  const router = useRouter()
  const { switchToWorkspace } = useActiveWorkspace()
  const { invitations, loading, error, respondingId, accept, decline } = useMyInvitations()

  // Falls back to sample invitations only once the real fetch has settled
  // empty (never while `loading`), same rule as MarketplaceTasksCard's
  // `displayTasks` — this is layout preview content, not real backend data.
  const displayInvitations =
    !error && !loading && invitations.length === 0 ? mockPendingInvitations : invitations
  const widgetInvitationCount =
    preset === "expanded" ? WIDGET_INVITATION_COUNT_EXPANDED : WIDGET_INVITATION_COUNT
  const visibleInvitations = displayInvitations.slice(0, widgetInvitationCount)

  async function handleAccept(invitationId: string) {
    if (invitationId.startsWith("mock-")) {
      toast.add({ type: "info", title: "This is sample data", description: "Nothing to accept yet." })
      return
    }
    const result = await accept(invitationId)
    if (!result) return
    toast.add({
      type: "success",
      title: "Invitation accepted",
      description: `You've joined ${result.workspaceName}.`,
    })
    await switchToWorkspace(result.workspaceId)
    router.push("/dashboard")
  }

  async function handleDecline(invitationId: string) {
    if (invitationId.startsWith("mock-")) {
      toast.add({ type: "info", title: "This is sample data", description: "Nothing to decline yet." })
      return
    }
    const ok = await decline(invitationId)
    if (ok) {
      toast.add({ type: "info", title: "Invitation declined" })
    }
  }

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href="/dashboard/my-invitations"
          className="min-w-0 truncate text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
        >
          Invitations
        </Link>
        {!loading && <Badge variant="secondary">{displayInvitations.length}</Badge>}
      </div>

      <div className="flex flex-col gap-0.5">
        {error && <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>}

        {!error &&
          visibleInvitations.map((invitation, index) => {
            const expiry = formatExpiry(
              invitation.status,
              invitation.expiresAt,
              invitation.respondedAt
            )
            const isResponding = respondingId === invitation.id
            return (
              <div
                key={invitation.id}
                className={cn(
                  "items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60",
                  index < COMPACT_INVITATION_COUNT ? "flex" : "hidden @sm:flex"
                )}
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Mail className="size-3.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">
                    Join as {formatRole(invitation.role)}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{expiry.label}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Decline invitation"
                    disabled={isResponding}
                    onClick={() => handleDecline(invitation.id)}
                    className="border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive dark:bg-transparent dark:hover:border-destructive/60 dark:hover:bg-destructive/10"
                  >
                    <X className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label="Accept invitation"
                    disabled={isResponding}
                    onClick={() => handleAccept(invitation.id)}
                    className="border-emerald-500/40 text-emerald-600 hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-600 dark:border-emerald-400/40 dark:bg-transparent dark:text-emerald-400 dark:hover:border-emerald-400/60 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400"
                  >
                    <Check className="size-3.5" />
                  </Button>
                </div>
              </div>
            )
          })}

        {!error && !loading && visibleInvitations.length === 0 && (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">
            No pending invitations.
          </p>
        )}
      </div>
    </Card>
  )
}
