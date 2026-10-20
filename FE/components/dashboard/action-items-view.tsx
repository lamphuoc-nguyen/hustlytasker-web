"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Bell, CreditCard, Inbox, MailCheck } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format-bytes"
import { canManageWorkspace } from "@/lib/access"
import { getUsage } from "@/lib/api"
import type { UsageResponse } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { useNotifications } from "@/lib/hooks/use-notifications"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { buttonVariants } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import TaskRequestsView from "@/components/dashboard/task-requests-view"
import MyInvitationsView from "@/components/dashboard/my-invitations-view"
import NotificationsView from "@/components/dashboard/notifications-view"
import { ProgressRing } from "@/components/dashboard/project/project-progress"
import { WorkspaceLoading } from "@/components/dashboard/workspace-gate"

export type ActionItemsSection = "requests" | "invitations" | "notifications" | "billing"

/**
 * "Action Items" (the top bar's inbox): everything waiting on you, one list down the side — client requests to
 * accept, workspace invitations to answer, unread notifications, and the plan's billing and storage.
 */
export default function ActionItemsView({ section: requested }: { section: ActionItemsSection | null }) {
  const router = useRouter()
  const pathname = usePathname()
  const { workspaceId, workspaceRole, profile, loading } = useActiveWorkspace()
  const isManager = canManageWorkspace(workspaceRole)
  const isOwner = profile?.role === "OWNER"
  const pendingRequests = usePendingClientRequestCount(workspaceId, isManager)
  const { invitations } = useMyInvitations()
  const { unreadCount } = useNotifications()

  const sections: { key: ActionItemsSection; label: string; icon: typeof Inbox; count: number; shown: boolean }[] = [
    { key: "requests", label: "Client requests", icon: Inbox, count: pendingRequests, shown: isManager },
    { key: "invitations", label: "Workspace invitations", icon: MailCheck, count: invitations.length, shown: true },
    { key: "notifications", label: "Notifications", icon: Bell, count: unreadCount, shown: true },
    { key: "billing", label: "Billing & storage", icon: CreditCard, count: 0, shown: isOwner },
  ]
  const visible = sections.filter((s) => s.shown)
  // Opens on the first section with something in it, unless the address names one.
  const section =
    (requested && visible.some((s) => s.key === requested) ? requested : null) ??
    visible.find((s) => s.count > 0)?.key ??
    visible[0]?.key ??
    "notifications"

  // Which sections exist depends on the role — wait for it rather than open on the wrong one.
  if (loading) return <WorkspaceLoading />

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start">
      <nav aria-label="Action items" className="flex shrink-0 flex-col gap-0.5 md:sticky md:top-4 md:w-56">
        <h1 className="px-2.5 pb-2 text-sm font-semibold">Action Items</h1>
        {visible.map(({ key, label, icon: Icon, count }) => (
          <button
            key={key}
            type="button"
            aria-current={section === key ? "page" : undefined}
            onClick={() => router.replace(`${pathname}?section=${key}`, { scroll: false })}
            className={cn(
              "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              section === key && "bg-muted font-medium text-foreground"
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {count > 0 && (
              <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        {section === "requests" ? (
          <TaskRequestsView />
        ) : section === "invitations" ? (
          <MyInvitationsView />
        ) : section === "billing" ? (
          <BillingSection profileId={profile?.id ?? null} />
        ) : (
          <NotificationsView />
        )}
      </div>
    </div>
  )
}

function BillingSection({ profileId }: { profileId: string | null }) {
  const [usage, setUsage] = useState<UsageResponse | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    getUsage(profileId)
      .then(({ data }) => {
        if (!cancelled) setUsage(data)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const percent =
    usage?.storageLimitBytes && usage.storageLimitBytes > 0
      ? Math.min(100, Math.round((usage.storageUsedBytes / usage.storageLimitBytes) * 100))
      : null
  const nearlyFull = percent !== null && percent >= 90

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <CreditCard className="size-4" aria-hidden="true" />
          Billing &amp; storage
        </h2>
        <HelpTip topic="Billing & storage" content="Payment issues and storage warnings." />
      </div>
      {failed ? (
        <p className="text-sm text-muted-foreground">Couldn&apos;t read this plan&apos;s usage.</p>
      ) : !usage ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div
          className={cn(
            "flex flex-wrap items-center gap-4 rounded-xl border p-4",
            nearlyFull ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"
          )}
        >
          {percent !== null && <ProgressRing percent={percent} className="size-10" />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {nearlyFull ? "Storage is nearly full" : "Storage"}{" "}
              <span className="font-normal text-muted-foreground">
                {formatBytes(usage.storageUsedBytes)}
                {usage.storageLimitBytes ? ` of ${formatBytes(usage.storageLimitBytes)}` : ""}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {nearlyFull
                ? "Free up space in Storage or upgrade the plan before uploads stop."
                : "Nothing needs your attention."}
            </p>
          </div>
          <div className="flex gap-2">
            <Link href="/dashboard/files" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Open storage
            </Link>
            <Link href="/dashboard/settings/billing" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Open billing
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
