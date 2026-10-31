"use client"

import { useRouter } from "next/navigation"
import { Check, Mail, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { formatExpiry, formatRole } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"

export default function MyInvitationsView() {
  const router = useRouter()
  const { joinTeam, switchToWorkspace } = useActiveWorkspace()
  const { invitations, loading, error, respondingId, accept, decline } = useMyInvitations()

  async function handleAccept(invitationId: string) {
    const result = await accept(invitationId)
    if (!result) return
    if (result.workspaceId) {
      toast.add({
        type: "success",
        title: "Invitation accepted",
        description: `You've joined ${result.workspaceName}.`,
      })
      await switchToWorkspace(result.workspaceId)
    } else if (result.profileId) {
      // An agency invitation gives no folder: one appears once a task in it is assigned to them.
      toast.add({
        type: "success",
        title: `You've joined ${result.profileName ?? "the agency"}`,
        description: "Tasks assigned to you will appear here.",
      })
      await joinTeam(result.profileId)
    }
    router.push("/dashboard")
  }

  async function handleDecline(invitationId: string) {
    const ok = await decline(invitationId)
    if (ok) {
      toast.add({ type: "info", title: "Invitation declined" })
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold text-foreground">
          My Invitations
        </h1>
        {/* One loading string per view: the body below says "Loading…", so the count waits without its own. */}
        {!loading && (
          <p className="mt-1 text-sm text-muted-foreground">
            {`${invitations.length} pending ${invitations.length === 1 ? "invitation" : "invitations"}`}
          </p>
        )}
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : invitations.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm text-muted-foreground">
            You have no pending invitations right now.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {invitations.map((invitation) => {
            const expiry = formatExpiry(invitation.status, invitation.expiresAt, invitation.respondedAt)
            const isResponding = respondingId === invitation.id
            return (
              <Card key={invitation.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Mail className="size-4" />
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">
                      {invitation.workspaceName || invitation.profileName
                        ? `Join ${invitation.workspaceName ?? invitation.profileName} as ${formatRole(invitation.role)}`
                        : `Invitation to join as ${formatRole(invitation.role)}`}
                    </span>
                    {/*
                      QA S6 (BUG-S6-005): whose folder it is and who asked. The card used to show the role and the
                      expiry alone, under a header still naming the reader's OWN agency — so the accept/decline it
                      asks for had to be made without knowing which organisation it is for.
                    */}
                    {((invitation.workspaceName && invitation.profileName) || invitation.invitedByName) && (
                      <span className="text-xs text-muted-foreground">
                        {[
                          // An agency invitation has the agency's name in the line above.
                          invitation.workspaceName && invitation.profileName,
                          invitation.invitedByName && `invited by ${invitation.invitedByName}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                    <span
                      className={cn(
                        "text-xs",
                        expiry.urgency === "soon" || expiry.urgency === "today"
                          ? "font-medium text-amber-800 dark:text-amber-400"
                          : expiry.urgency === "expired"
                            ? "font-medium text-destructive"
                            : "text-muted-foreground"
                      )}
                    >
                      Expires {expiry.label.toLowerCase()}
                    </span>
                    {invitation.message && (
                      <span className="mt-1 text-sm text-muted-foreground italic">
                        &ldquo;{invitation.message}&rdquo;
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={isResponding}
                    onClick={() => handleDecline(invitation.id)}
                  >
                    <X className="size-3.5" />
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    className="gap-1.5"
                    disabled={isResponding}
                    onClick={() => handleAccept(invitation.id)}
                  >
                    <Check className="size-3.5" />
                    Accept
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
