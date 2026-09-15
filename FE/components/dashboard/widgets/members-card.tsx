"use client"

import Link from "next/link"

import { cn, getInitials } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { formatRole } from "@/lib/format-invitation"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"

const WIDGET_MEMBER_COUNT = 5
// "Expanded" already forces the widget to full row width (see
// board-widgets-panel.tsx), which alone reveals the rows between
// COMPACT_MEMBER_COUNT and WIDGET_MEMBER_COUNT via the `@sm:` breakpoint
// below — but a full workspace can easily have more members than that cap
// ever showed in the first place. Raise the cap itself in expanded mode so
// "let one widget dominate the panel" also means more real rows, not just
// revealing ones that were already capped out.
const WIDGET_MEMBER_COUNT_EXPANDED = 10
// Below `@sm` (see the card's `@container` below), only the first
// COMPACT_MEMBER_COUNT rows are shown — the rest are still rendered (cheap,
// already fetched) but `hidden` until the container is wide enough, so a
// narrow panel or a manually-shrunk widget shows less at a glance while a
// wide one shows the full list, without a separate JS size branch.
const COMPACT_MEMBER_COUNT = 3

export default function MembersCard({
  preset = "comfortable",
}: {
  // Optional, defaults to "comfortable" — same convention as NetSalaryCard,
  // in case this card is ever rendered somewhere with no preset concept.
  preset?: BoardWidgetSizePreset
}) {
  const { profile, workspaceId } = useActiveWorkspace()
  const { members, error } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const widgetMemberCount = preset === "expanded" ? WIDGET_MEMBER_COUNT_EXPANDED : WIDGET_MEMBER_COUNT
  const visibleMembers = members.slice(0, widgetMemberCount)

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard/members"
          className="text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
        >
          Members
        </Link>
        <Badge variant="secondary">{members.length}</Badge>
      </div>

      <div className="flex flex-col gap-0.5">
        {error && <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>}

        {!error &&
          visibleMembers.map((member, index) => {
            const label = memberDisplayName(member)
            return (
              <div
                key={member.userId}
                className={cn(
                  "items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60",
                  index < COMPACT_MEMBER_COUNT ? "flex" : "hidden @sm:flex"
                )}
              >
                <Avatar size="sm">
                  <AvatarImage src={member.avatarUrl ?? undefined} alt={label} />
                  <AvatarFallback className="text-[10px]">{getInitials(label)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">{label}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {formatRole(member.role)}
                  </span>
                </div>
              </div>
            )
          })}

        {!error && visibleMembers.length === 0 && (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">No members yet.</p>
        )}
      </div>
    </Card>
  )
}
