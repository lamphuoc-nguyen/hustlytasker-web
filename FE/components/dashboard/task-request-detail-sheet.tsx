"use client"

import { useEffect, useState } from "react"
import { Check, Folder, LayoutGrid, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, getClientRequest } from "@/lib/api"
import { decodePortalText } from "@/lib/portal-text"
import type { ClientRequestDetailResponse, ClientRequestStatus, ClientRequestSummaryResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  EditableCard,
  LinkRow,
  Row,
  Section,
  TimelineEntry,
  formatDateTime,
} from "@/components/dashboard/task/task-detail-parts"
import { desiredDeadlineFields, formatDeadlineWith } from "@/lib/deadline"

/** "Oct 29, 2026, 6:00 PM" in the viewer's zone; a whole-day wish as its date only. */
const DESIRED_DEADLINE_FORMAT: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }

type Tab = "main" | "resources"

const STATUS_LABELS: Record<ClientRequestStatus, string> = {
  NEW: "New",
  REVIEWING: "Reviewing",
  ACCEPTED: "Accepted",
  REJECTED: "Declined",
}

const STATUS_STYLES: Record<ClientRequestStatus, string> = {
  NEW: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  REVIEWING: "bg-amber-500/10 text-amber-800 dark:text-amber-400",
  ACCEPTED: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-400",
  REJECTED: "bg-destructive/10 text-destructive",
}

const URL_PATTERN = /^https?:\/\/\S+$/i

/** A single http(s) link opens in a new tab; anything else the client typed is shown as-is. */
function IntakeRow({ label, value }: { label: string; value: string | null | undefined }) {
  // The API stores what the client typed HTML-escaped; show their "&", not "&amp;".
  const text = decodePortalText(value)?.trim()
  if (!text) return null
  if (URL_PATTERN.test(text)) return <LinkRow label={label} href={text} />
  return (
    <div className="flex flex-col gap-0.5 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium break-words whitespace-pre-wrap text-foreground">{text}</span>
    </div>
  )
}

function LongText({
  value,
  loading,
  emptyLabel,
}: {
  value: string | null | undefined
  loading: boolean
  emptyLabel: string
}) {
  if (loading) {
    return (
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    )
  }
  const text = value?.trim()
  if (!text) return <span className="text-sm text-muted-foreground">{emptyLabel}</span>
  return <p className="text-sm break-words whitespace-pre-wrap text-foreground">{text}</p>
}

interface TaskRequestDetailSheetProps {
  workspaceId: string
  /**
   * The inbox row to show; `null` closes the sheet. Its title/video list/type are display-ready (the inbox decodes
   * the API's HTML-escaping); the full intake form loaded here is decoded by this sheet.
   */
  request: ClientRequestSummaryResponse | null
  clientName: string
  parentClientName: string | null
  busy: boolean
  /** Off for a declined request: it can only be accepted from here. */
  canDecline?: boolean
  onOpenChange: (open: boolean) => void
  onAccept: () => void
  onDecline: () => void
}

/**
 * A client request laid out like the task page's TaskDetailModal (same sheet, header, Main/Resources tabs and
 * cards) — but read-only: a request isn't a Task until it's accepted, so there's no status/assignee/finance
 * editing, only Accept / Decline. The row's summary renders at once; the full intake form loads on open.
 */
export default function TaskRequestDetailSheet({
  workspaceId,
  request,
  clientName,
  parentClientName,
  busy,
  canDecline = true,
  onOpenChange,
  onAccept,
  onDecline,
}: TaskRequestDetailSheetProps) {
  const requestId = request?.id ?? null
  const [detail, setDetail] = useState<ClientRequestDetailResponse | null>(null)
  const [detailError, setDetailError] = useState<{ id: string; message: string } | null>(null)
  // Tab choice belongs to one request — opening another starts back on Main.
  const [tabState, setTabState] = useState<{ id: string | null; tab: Tab }>({ id: requestId, tab: "main" })
  const tab: Tab = tabState.id === requestId ? tabState.tab : "main"

  useEffect(() => {
    if (!requestId) return
    let cancelled = false
    getClientRequest(workspaceId, requestId)
      .then(({ data }) => {
        if (!cancelled) setDetail(data)
      })
      .catch((err) => {
        if (cancelled) return
        setDetailError({
          id: requestId,
          // Backend messages are Vietnamese (and the 500 one is generic) — this note only has to say the extra
          // intake fields didn't load; the summary above is still accurate.
          message:
            err instanceof ApiError && err.status === 404
              ? "the full request isn't available from the server."
              : "couldn't load the full request. Try reopening it.",
        })
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, requestId])

  const current = detail && detail.id === requestId ? detail : null
  const currentError = detailError && detailError.id === requestId ? detailError.message : null
  const loadingDetail = !current && !currentError

  const status = current?.status ?? request?.status ?? "NEW"
  const hasIntakeLinks = Boolean(
    current &&
      [current.rawFootage, current.collectFile, current.bRoll, current.refs, current.submitFolder].some((v) =>
        v?.trim()
      )
  )

  return (
    <Sheet open={request !== null} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className="flex h-full w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-3xl"
      >
        {request && (
          <>
            <SheetTitle className="sr-only">{request.title}</SheetTitle>

            <Tabs
              value={tab}
              onValueChange={(v) => v && setTabState({ id: requestId, tab: v as Tab })}
              className="flex flex-col"
            >
              <div className="sticky top-0 z-10 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Task request
                  </span>
                  <SheetClose
                    aria-label="Close"
                    className="rounded-md p-1.5 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <X className="size-4" />
                  </SheetClose>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <span className="min-w-0 truncate text-2xl font-bold text-foreground">{request.title}</span>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Badge className={cn("h-6 min-w-[6.5rem] gap-1.5 border-none px-2.5", STATUS_STYLES[status])}>
                        <span className="size-1.5 rounded-full bg-current" />
                        {STATUS_LABELS[status]}
                      </Badge>
                      {request.desiredType && (
                        <Badge variant="outline" className="h-6 min-w-[6.5rem] px-2.5">
                          {request.desiredType}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    Client
                    <span className="truncate font-medium text-foreground">{clientName}</span>
                    {parentClientName && <span className="truncate">· {parentClientName}</span>}
                  </span>
                  <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    Submitted
                    <span className="font-medium text-foreground">{formatDateTime(request.createdAt)}</span>
                    {request.submittedVia === "SHARE_LINK" && "via share link"}
                  </span>

                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <TabsList className="self-start">
                      <TabsTrigger value="main" className="gap-1.5">
                        <LayoutGrid className="size-3.5" />
                        Main
                      </TabsTrigger>
                      <TabsTrigger value="resources" className="gap-1.5">
                        <Folder className="size-3.5" />
                        Resources
                      </TabsTrigger>
                    </TabsList>
                    <div className="flex items-center gap-1.5">
                      {canDecline && (
                        <Button size="sm" variant="outline" disabled={busy} onClick={onDecline} className="gap-1">
                          <X aria-hidden="true" />
                          Decline
                        </Button>
                      )}
                      <Button size="sm" disabled={busy} onClick={onAccept} className="gap-1">
                        <Check aria-hidden="true" />
                        Accept
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-4 px-5 py-4">
                {currentError && (
                  <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    Showing the summary only — {currentError}
                  </p>
                )}

                <TabsContent value="main" className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:grid-rows-2">
                    <EditableCard title="Video list" className="sm:row-span-2">
                      <LongText value={request.videoList} loading={false} emptyLabel="No videos listed." />
                    </EditableCard>

                    <EditableCard title="Desired deadline">
                      <span className="text-lg font-semibold text-foreground">
                        {formatDeadlineWith(desiredDeadlineFields(request), "en-US", DESIRED_DEADLINE_FORMAT) ?? "—"}
                      </span>
                    </EditableCard>

                    <EditableCard title="Client">
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-lg font-semibold text-foreground">{clientName}</span>
                        {parentClientName && (
                          <span className="truncate text-xs text-muted-foreground">{parentClientName}</span>
                        )}
                      </div>
                    </EditableCard>
                  </div>

                  {status === "REJECTED" && (
                    <EditableCard title="Decline note">
                      <LongText
                        value={decodePortalText(current?.rejectionNote)}
                        loading={loadingDetail}
                        emptyLabel="No reason was given."
                      />
                    </EditableCard>
                  )}

                  <EditableCard title="Notes">
                    <LongText value={decodePortalText(current?.notes)} loading={loadingDetail} emptyLabel="No notes." />
                  </EditableCard>

                  {(loadingDetail || current?.script?.trim()) && (
                    <EditableCard title="Script">
                      <LongText value={decodePortalText(current?.script)} loading={loadingDetail} emptyLabel="No script." />
                    </EditableCard>
                  )}
                </TabsContent>

                <TabsContent value="resources" className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
                    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Timeline</h3>
                    <ul className="flex flex-col gap-2">
                      {current?.reviewedAt && (
                        <TimelineEntry dotClassName="bg-sky-500">
                          {STATUS_LABELS[current.status]} · {formatDateTime(current.reviewedAt)}
                        </TimelineEntry>
                      )}
                      <TimelineEntry dotClassName="bg-muted-foreground/30">
                        Submitted · {formatDateTime(request.createdAt)}
                      </TimelineEntry>
                    </ul>
                  </div>

                  <Section title="Assets & links">
                    {loadingDetail ? (
                      <div className="flex flex-col gap-2 py-1.5">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-4 w-1/2" />
                      </div>
                    ) : hasIntakeLinks && current ? (
                      <>
                        <IntakeRow label="Raw footage" value={current.rawFootage} />
                        <IntakeRow label="Collect files" value={current.collectFile} />
                        <IntakeRow label="B-roll" value={current.bRoll} />
                        <IntakeRow label="References" value={current.refs} />
                        <IntakeRow label="Submit folder" value={current.submitFolder} />
                      </>
                    ) : (
                      <p className="py-1.5 text-sm text-muted-foreground">
                        {current ? "No assets or links were provided." : "Not available."}
                      </p>
                    )}
                  </Section>

                  <Section title="Request">
                    <Row label="Status" value={STATUS_LABELS[status]} />
                    <Row label="Type" value={request.desiredType} />
                    <Row
                      label="Submitted via"
                      value={request.submittedVia === "SHARE_LINK" ? "Share link" : request.submittedVia}
                    />
                    <Row label="Submitted" value={formatDateTime(request.createdAt)} />
                    <Row label="Reviewed" value={formatDateTime(current?.reviewedAt ?? null)} />
                    <Row label="Decline note" value={current?.rejectionNote} />
                  </Section>
                </TabsContent>
              </div>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
