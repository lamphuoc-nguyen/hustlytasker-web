"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CheckCircle2, ClipboardList, Clock, Plus, XCircle } from "lucide-react"

import { ApiError, getPortalRequests } from "@/lib/api"
import type { ClientRequestStatus, PortalRequestSummary } from "@/lib/api"
import { cn } from "@/lib/utils"
import { usePortal } from "@/lib/hooks/use-portal"
import { formatPortalDate, formatPortalDeadline, formatPortalDateTime } from "@/lib/portal-format"
import { decodePortalText } from "@/lib/portal-text"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import NewRequestDialog from "@/components/portal/new-request-dialog"
import { desiredDeadlineFields } from "@/lib/deadline"

const STATUS_COPY: Record<
  ClientRequestStatus,
  { label: string; icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  NEW: { label: "Waiting for review", icon: Clock, className: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  REVIEWING: { label: "In review", icon: Clock, className: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  ACCEPTED: {
    label: "Accepted",
    icon: CheckCircle2,
    className: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
  },
  REJECTED: { label: "Declined", icon: XCircle, className: "bg-muted text-muted-foreground" },
}

/**
 * The work this client has asked for through "New request", and where each ask stands. Before this page a request
 * vanished the moment it was sent: nothing reached the Action Tray until the team accepted it, and a declined one
 * never came back at all.
 *
 * Fetched here rather than from the portal snapshot: it's its own endpoint, and only this page needs it.
 */
export default function PortalRequestsView() {
  // Round B/C: requests are filed under `workspaces` (the snapshot's `periods` are payroll periods now).
  const { token, tasks, brands, workspaces, acceptsRequests } = usePortal()
  const [reloadToken, setReloadToken] = useState(0)
  const [requests, setRequests] = useState<PortalRequestSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    getPortalRequests(token)
      .then(({ data }) => {
        if (cancelled) return
        setRequests(data)
        setError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setError(
          err instanceof ApiError && err.status === 429
            ? "Too many refreshes. Wait a minute and try again."
            : "Couldn't load your requests. Please try again."
        )
      })
    return () => {
      cancelled = true
    }
  }, [token, reloadToken])

  const base = `/share/${encodeURIComponent(token)}`
  // Same condition the Action Tray uses: with no workspace to file under, or the team's switch off, the wizard
  // can't submit anything.
  const canRequest = workspaces.length > 0 && acceptsRequests

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-1.5">
        <h1 className="font-heading text-2xl font-semibold text-foreground">Requests</h1>
        <HelpTip topic="Requests" content="Work you've asked the team for, and where each request stands." />
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <Button onClick={() => setDialogOpen(true)} disabled={!canRequest} className="gap-1.5">
          <Plus className="size-4" />
          New request
        </Button>
        {!acceptsRequests && (
          <p className="max-w-xs text-right text-xs text-muted-foreground">
            The team has paused new requests — reach out to them directly if you need something.
          </p>
        )}
      </div>
    </div>
  )

  const dialog = (
    <NewRequestDialog
      open={dialogOpen}
      onOpenChange={(open) => {
        setDialogOpen(open)
        // The wizard doesn't report success back; re-reading on close is cheap and covers it.
        if (!open) setReloadToken((t) => t + 1)
      }}
    />
  )

  if (error && !requests) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => setReloadToken((t) => t + 1)}>
            Try again
          </Button>
        </div>
        {dialog}
      </div>
    )
  }

  if (!requests) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        {dialog}
      </div>
    )
  }

  if (requests.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        {/* WP3.D: the design system's Empty (title, one line). */}
        <Empty className="gap-3 border border-border bg-card/50 px-6 py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardList aria-hidden="true" />
            </EmptyMedia>
            <div className="flex items-center gap-1.5">
              <EmptyTitle>No requests yet</EmptyTitle>
              {/* Paused: the header already says so, and what this list is for only needs a (?) — named apart from the
                  header's "About Requests". */}
              {!acceptsRequests && (
                <HelpTip label="About the request list" content="Requests you send the team will show up here." />
              )}
            </div>
            {canRequest ? (
              <EmptyDescription>Need something new? Send a request and follow it here.</EmptyDescription>
            ) : (
              acceptsRequests && (
                <EmptyDescription>
                  New requests aren&apos;t available yet — the team has no active folder to add them to.
                </EmptyDescription>
              )
            )}
          </EmptyHeader>
        </Empty>
        {dialog}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      <ul className="flex flex-col gap-3">
        {requests.map((request) => {
          const copy = STATUS_COPY[request.status]
          const StatusIcon = copy.icon
          // Only worth naming when the link actually spans more than one brand / workspace.
          const brandName =
            brands.length > 1 ? brands.find((brand) => brand.id === request.clientId)?.name : undefined
          const workspaceName =
            workspaces.length > 1
              ? workspaces.find((workspace) => workspace.id === request.workspaceId)?.name
              : undefined
          const desired = formatPortalDeadline(desiredDeadlineFields(request))
          const neededBy = desired ? `Needed by ${desired}` : null
          const meta = [brandName, workspaceName, decodePortalText(request.desiredType), neededBy].filter((value): value is string =>
            Boolean(value)
          )
          const acceptedTask = request.taskId ? tasks.find((task) => task.id === request.taskId) : undefined

          return (
            <li key={request.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium break-words text-foreground">{decodePortalText(request.title)}</p>
                  <p className="text-xs text-muted-foreground">
                    Sent {formatPortalDateTime(request.createdAt)}
                    {meta.length > 0 && ` · ${meta.join(" · ")}`}
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
                    copy.className
                  )}
                >
                  <StatusIcon className="size-3.5" />
                  {copy.label}
                </span>
              </div>

              {request.videoList && (
                <p className="line-clamp-3 text-sm break-words whitespace-pre-wrap text-muted-foreground">
                  {decodePortalText(request.videoList)}
                </p>
              )}

              {request.status === "ACCEPTED" && (
                <p className="text-sm text-foreground">
                  {acceptedTask ? (
                    <>
                      It&apos;s now in your work as{" "}
                      <Link href={base} className="font-medium text-primary hover:underline">
                        &ldquo;{acceptedTask.title}&rdquo;
                      </Link>
                      .
                    </>
                  ) : (
                    "The team added this to their work."
                  )}
                  {request.reviewedAt && (
                    <span className="text-muted-foreground"> · {formatPortalDate(request.reviewedAt)}</span>
                  )}
                </p>
              )}

              {request.status === "REJECTED" && (
                <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-foreground">
                  {request.rejectionNote ? (
                    <>
                      <span className="font-medium">Note from the team:</span>{" "}
                      <span className="break-words whitespace-pre-wrap">{decodePortalText(request.rejectionNote)}</span>
                    </>
                  ) : (
                    "The team declined this request."
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {dialog}
    </div>
  )
}
