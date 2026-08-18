"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { ApiError, getInvitationHistory, getProfileMembers } from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceInvitationResponse } from "@/lib/api"
import { formatExpiry, formatRole } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import InviteDialog from "@/components/dashboard/invite-dialog"

const urgencyDot: Record<string, string> = {
  normal: "bg-muted-foreground/50",
  soon: "bg-amber-500",
  today: "bg-amber-500",
}

export default function InvitationsCard() {
  const { profile, workspaceId } = useActiveWorkspace()

  const [invitations, setInvitations] = useState<WorkspaceInvitationResponse[]>([])
  const [membersById, setMembersById] = useState<Map<string, ProfileMemberResponse>>(new Map())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!profile || !workspaceId) return
    let cancelled = false

    async function run() {
      if (!profile || !workspaceId) return
      try {
        const [historyRes, membersRes] = await Promise.all([
          getInvitationHistory(profile.id, workspaceId, "PENDING"),
          getProfileMembers(profile.id),
        ])
        if (cancelled) return
        setInvitations(historyRes.data)
        setMembersById(new Map(membersRes.data.map((m) => [m.userId, m])))
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load invitations.")
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [profile, workspaceId])

  const pendingInvitations = invitations.slice(0, 4)

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-foreground">Invitations</h3>
          <p className="text-xs text-muted-foreground">{invitations.length} pending</p>
        </div>
        {workspaceId && (
          <InviteDialog
            workspaceId={workspaceId}
            onInvited={() => {
              if (!profile || !workspaceId) return
              getInvitationHistory(profile.id, workspaceId, "PENDING").then((res) =>
                setInvitations(res.data)
              )
            }}
          />
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        {error && <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>}

        {!error &&
          pendingInvitations.map((invitation) => {
            const member = membersById.get(invitation.invitedUserId)
            const label = member?.displayName || member?.username || invitation.invitedUserId
            const expiry = formatExpiry(
              invitation.status,
              invitation.expiresAt,
              invitation.respondedAt
            )
            return (
              <div
                key={invitation.id}
                className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60"
              >
                <Avatar size="sm">
                  <AvatarImage src={member?.avatarUrl ?? undefined} alt={label} />
                  <AvatarFallback className="text-[10px]">
                    {getInitials(label)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">{label}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {formatRole(invitation.role)}
                  </span>
                </div>
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    urgencyDot[expiry.urgency] ?? "bg-muted-foreground/50"
                  )}
                  title={expiry.label}
                />
              </div>
            )
          })}

        {!error && pendingInvitations.length === 0 && (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">
            No pending invitations.
          </p>
        )}
      </div>

      <Link
        href="/dashboard/invitations"
        className="flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        View all invitations
        <ArrowRight className="size-3.5" />
      </Link>
    </Card>
  )
}
