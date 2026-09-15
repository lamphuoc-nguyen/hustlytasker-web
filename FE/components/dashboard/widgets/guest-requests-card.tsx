"use client"

import { useState, type DragEvent } from "react"
import { Check, X } from "lucide-react"

import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { EXTERNAL_TASK_DRAG_TYPE, type ExternalTaskDragPayload } from "@/lib/kanban-drop"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

interface GuestRequest {
  id: string
  guestName: string
  taskTitle: string
  requestedAt: string
}

/**
 * No guest-access-request API exists yet (see `guestName` on
 * ReviewCommentResponse for the only related concept in the backend) — this
 * card is mocked ahead of that endpoint landing, same as net-salary-card and
 * rankings-card.
 */
const MOCK_GUEST_REQUESTS: GuestRequest[] = [
  {
    id: "gr-1",
    guestName: "Daniela Ortiz",
    taskTitle: "Product launch teaser",
    requestedAt: "2h ago",
  },
  {
    id: "gr-2",
    guestName: "Marcus Lee",
    taskTitle: "Q3 campaign edit",
    requestedAt: "5h ago",
  },
  {
    id: "gr-3",
    guestName: "Priya Nair",
    taskTitle: "Client review — teaser v2",
    requestedAt: "1d ago",
  },
  {
    id: "gr-4",
    guestName: "Tomás Rivera",
    taskTitle: "Behind-the-scenes vlog cut",
    requestedAt: "1d ago",
  },
  {
    id: "gr-5",
    guestName: "Yuki Tanaka",
    taskTitle: "Sponsor deliverable review",
    requestedAt: "2d ago",
  },
]

// Widget-level cap, same convention as MembersCard's WIDGET_MEMBER_COUNT —
// "expanded" (see board-widgets-panel.tsx) raises this so there's actually
// more to show, not just more room to show the same handful in.
const WIDGET_REQUEST_COUNT = 3
const WIDGET_REQUEST_COUNT_EXPANDED = 5
// See MembersCard for why this is a CSS-visibility split rather than a
// smaller `.slice()` — the extra rows are still rendered, just `hidden`
// until the card's own `@container` box is wide enough.
const COMPACT_REQUEST_COUNT = 2

export default function GuestRequestsCard({
  preset = "comfortable",
}: {
  preset?: BoardWidgetSizePreset
}) {
  const [requests, setRequests] = useState(MOCK_GUEST_REQUESTS)

  function resolve(id: string) {
    setRequests((prev) => prev.filter((request) => request.id !== id))
  }

  // Drag-to-approve, mirroring MarketplaceTasksCard — see lib/kanban-drop.ts
  // for why this is native HTML5 DnD rather than dnd-kit. There's no
  // "approve" API to call (see the MOCK_GUEST_REQUESTS comment above), so a
  // successful drop just runs the same `resolve` a click on the checkmark
  // does.
  function handleDragStart(e: DragEvent, request: GuestRequest) {
    const payload: ExternalTaskDragPayload = {
      source: "guest",
      id: request.id,
      title: request.taskTitle,
      assignee: request.guestName,
    }
    e.dataTransfer.setData(EXTERNAL_TASK_DRAG_TYPE, JSON.stringify(payload))
    e.dataTransfer.effectAllowed = "move"
  }

  function handleDragEnd(e: DragEvent, requestId: string) {
    if (e.dataTransfer.dropEffect === "move") resolve(requestId)
  }

  const widgetRequestCount = preset === "expanded" ? WIDGET_REQUEST_COUNT_EXPANDED : WIDGET_REQUEST_COUNT
  const visibleRequests = requests.slice(0, widgetRequestCount)

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">Guest Requests</h3>
        <Badge variant="secondary">{requests.length}</Badge>
      </div>

      <div className="flex flex-col gap-0.5">
        {visibleRequests.map((request, index) => (
          <div
            key={request.id}
            draggable
            onDragStart={(e) => handleDragStart(e, request)}
            onDragEnd={(e) => handleDragEnd(e, request.id)}
            title="Drag onto the board to approve and add it as a card"
            className={cn(
              // select-none: without it, a drag gesture starting over the
              // guest name text triggers the browser's text-selection drag
              // instead of the native element drag (draggable above), so
              // the card silently refuses to budge.
              "items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/60 cursor-grab select-none active:cursor-grabbing",
              index < COMPACT_REQUEST_COUNT ? "flex" : "hidden @sm:flex"
            )}
          >
            <Avatar size="sm">
              <AvatarFallback className="text-[10px]">
                {getInitials(request.guestName)}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm text-foreground">{request.guestName}</span>
              <span className="truncate text-[11px] text-muted-foreground">
                Wants access to &ldquo;{request.taskTitle}&rdquo; · {request.requestedAt}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                size="icon-xs"
                variant="outline"
                aria-label="Approve"
                onClick={() => resolve(request.id)}
                className="border-emerald-500/40 text-emerald-600 hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-600 dark:border-emerald-400/40 dark:bg-transparent dark:text-emerald-400 dark:hover:border-emerald-400/60 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400"
              >
                <Check className="size-3.5" />
              </Button>
              <Button
                size="icon-xs"
                variant="outline"
                aria-label="Deny"
                onClick={() => resolve(request.id)}
                className="border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive dark:bg-transparent dark:hover:border-destructive/60 dark:hover:bg-destructive/10"
              >
                <X className="size-3.5" />
              </Button>
            </div>
          </div>
        ))}

        {requests.length === 0 && (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">
            No pending guest requests.
          </p>
        )}
      </div>
    </Card>
  )
}
