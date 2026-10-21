import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ReviewAssetVersionItem, ReviewStatusHistoryEntry } from "@/lib/api"
import ReviewHistory, {
  activityLines,
  buildHistory,
  clientDecisionOf,
  isTaskStatusLine,
  standingApprovalAt,
  taskStatusRows,
} from "@/components/dashboard/review/review-history"
import { formatStatusHistoryRow, formatVietnamTime } from "@/components/dashboard/task-view/status-history-format"
import { StatusHistorySection } from "@/components/dashboard/task-view/task-status-history"
import { PendingReopenNotice } from "@/components/dashboard/review/video-review-panels"

function line(overrides: Partial<ReviewStatusHistoryEntry>): ReviewStatusHistoryEntry {
  return {
    id: "l-1",
    type: "TASK_STATUS",
    versionId: null,
    actorUserId: null,
    guestName: null,
    meta: null,
    createdAt: "2026-10-08T03:00:00Z",
    ...overrides,
  }
}

/** What GET /review/assets/{id}/status-history returns for one round: the send, the T2 reopen, a late click. */
const ENTRIES: ReviewStatusHistoryEntry[] = [
  line({
    id: "a-sent",
    type: "TASK_SENT_TO_CLIENT",
    actorUserId: "admin-1",
    actorType: "USER",
    actorName: "An",
    versionId: "v-1",
    versionNumber: 1,
    createdAt: "2026-10-08T02:00:00Z",
  }),
  line({
    id: "h-send",
    taskId: "task-1",
    fromStatus: "Đã nộp video (nội bộ)",
    toStatus: "Đã gửi video (khách)",
    outcome: "CHANGED",
    trigger: "GUIDED_BUTTON",
    actorType: "USER",
    actorUserId: "admin-1",
    actorName: "An",
    assetId: "asset-1",
    createdAt: "2026-10-08T02:00:00Z",
  }),
  line({
    id: "h-t2",
    taskId: "task-1",
    fromStatus: "Đã gửi video (khách)",
    toStatus: "Đã nhận feedback (khách)",
    outcome: "CHANGED",
    trigger: "CLIENT_SILENCE",
    switchCode: "T2",
    actorType: "SYSTEM",
    assetId: "asset-1",
    versionId: "v-1",
    versionNumber: 1,
    reason: "Auto: reopened after new feedback (last client comment 09:05, fired 09:35)",
    createdAt: "2026-10-08T02:35:00Z",
  }),
  line({
    id: "a-changes",
    type: "GUEST_DECISION_CHANGES_REQUESTED",
    guestName: "Client Co",
    actorType: "CLIENT",
    actorName: "Client Co",
    actorEmail: "client@example.com",
    versionId: "v-1",
    versionNumber: 1,
    createdAt: "2026-10-08T02:40:00Z",
  }),
  line({
    id: "h-click",
    taskId: "task-1",
    fromStatus: "Đã nhận feedback (khách)",
    toStatus: "Đã nhận feedback (khách)",
    outcome: "SKIPPED",
    skipReason: "ALREADY_IN_STATE",
    trigger: "CLIENT_REQUEST_CHANGES",
    switchCode: "C2",
    actorType: "CLIENT",
    actorName: "Client Co",
    actorEmail: "client@example.com",
    guestName: "Client Co",
    assetId: "asset-1",
    createdAt: "2026-10-08T02:40:00Z",
  }),
]

describe("the player's history lines", () => {
  it("tells the task's status rows from the cut's own activity", () => {
    expect(ENTRIES.filter(isTaskStatusLine).map((e) => e.id)).toEqual(["h-send", "h-t2", "h-click"])
    expect(activityLines(ENTRIES).map((e) => e.id)).toEqual(["a-sent", "a-changes"])
  })

  it("hands the task rows to the §14 formatter with every v2 field", () => {
    const rows = taskStatusRows(ENTRIES)
    expect(rows).toHaveLength(3)

    const reopen = formatStatusHistoryRow(rows[1])
    expect(reopen.changed).toBe(true)
    expect(reopen.from).toBe("Sent to client")
    expect(reopen.to).toBe("Client requested changes")
    expect(reopen.who).toBe("System")
    expect(reopen.source).toBe("Client quiet for 30 min")
    expect(reopen.switchName).toBe("T2 · Reopen after new feedback")
    expect(reopen.version).toBe("v1")
    expect(reopen.reason).toMatch(/^Auto: reopened after new feedback/)

    const click = formatStatusHistoryRow(rows[2])
    expect(click.changed).toBe(false)
    expect(click.outcome).toBe("Skipped")
    expect(click.skipReason).toBe("Already there")
    expect(click.who).toBe("Client · Client Co (client@example.com)")
    expect(click.switchName).toBe("C2 · Move task when the client requests changes")
  })

  it("keeps the cut's list to its activity, named and with the cut's version", () => {
    const versions: ReviewAssetVersionItem[] = []
    const events = buildHistory(ENTRIES, versions, (id) => (id === "admin-1" ? "An Nguyen" : null))
    expect(events.map((e) => e.id)).toEqual(["a-sent", "a-changes"])
    expect(events[0].who).toBe("An Nguyen")
    expect(events[0].detail).toBe("Version 1")
    expect(events[1].who).toBe("Client Co")
  })

  it("falls back to the server's name for someone no longer in the member list", () => {
    const events = buildHistory([ENTRIES[0]], [], () => null)
    expect(events[0].who).toBe("An")
  })

  it("labels the cut's own status changes in English", () => {
    const events = buildHistory(
      [line({ id: "a-status", type: "ASSET_STATUS_CHANGED", fromStatus: null, toStatus: "Hoàn tất", meta: { toStatus: "Hoàn tất" } })],
      [],
      () => null
    )
    expect(events[0].detail).toBe("Completed")
  })

  it("reads a standing approval from the cut's activity only", () => {
    const approved = line({ id: "a-ok", type: "GUEST_DECISION_APPROVED", createdAt: "2026-10-08T04:00:00Z" })
    const laterTaskRow = line({ id: "h-late", toStatus: "Hoàn tất", outcome: "CHANGED", createdAt: "2026-10-08T04:01:00Z" })
    expect(standingApprovalAt([approved, laterTaskRow])).toBe("2026-10-08T04:00:00Z")
    expect(standingApprovalAt([approved, ENTRIES[3]])).toBeNull()
    expect(standingApprovalAt([laterTaskRow])).toBeNull()
  })

  it("renders the player's status history from the cut's rows, newest first", () => {
    render(<StatusHistorySection rows={taskStatusRows(ENTRIES)} loading={false} error={null} onRetry={() => {}} />)
    const list = screen.getByRole("list", { name: "Status history, newest first" })
    const items = list.querySelectorAll("li")
    expect(items).toHaveLength(3)
    expect(items[0].textContent).toContain("Already there")
    expect(items[2].textContent).toContain("Sent to client")
  })
})

describe("PendingReopenNotice (staff)", () => {
  it("shows the server's reopen time in Vietnam time", () => {
    const at = new Date(Date.now() + 20 * 60_000)
    const vietnam = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at)
    render(<PendingReopenNotice reopensAt={at.toISOString()} />)
    const notice = screen.getByRole("status")
    expect(notice.textContent).toContain(vietnam)
    expect(notice.textContent).toContain("(Vietnam time)")
    expect(notice.textContent).toContain("30 minutes after their last one")
  })

  it("says nothing without a time or once it has passed", () => {
    const { container, rerender } = render(<PendingReopenNotice reopensAt={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<PendingReopenNotice reopensAt={new Date(Date.now() - 60_000).toISOString()} />)
    expect(container).toBeEmptyDOMElement()
  })
})

const A5 = "Đã gửi video (khách)"
const A6 = "Đã nhận feedback (khách)"

/** ClientDecisionServiceImpl.approveDeliverable: a skipped row to A5, client-named, no switch, no cut, no version. */
const PORTAL_APPROVE = line({
  id: "h-portal-ok",
  taskId: "task-1",
  fromStatus: A5,
  toStatus: A5,
  outcome: "SKIPPED",
  skipReason: "ALREADY_IN_STATE",
  trigger: "PORTAL",
  actorType: "CLIENT",
  actorName: "Northstar",
  reason: "Client approved on the portal. Stays at Sent to client until an admin marks it Completed.",
  createdAt: "2026-10-09T03:00:00Z",
})

/** ClientDecisionServiceImpl.requestChanges with C2 on: a real move, switch C2, no cut. */
const PORTAL_CHANGES = line({
  id: "h-portal-changes",
  taskId: "task-1",
  fromStatus: A5,
  toStatus: A6,
  outcome: "CHANGED",
  trigger: "PORTAL",
  switchCode: "C2",
  actorType: "CLIENT",
  actorName: "Northstar",
  reason: "Client requested changes on the portal",
  createdAt: "2026-10-08T05:00:00Z",
})

/** TaskSyncServiceImpl.settleTaskOnGuestApproved: the review link's approval, with its cut and version. */
const LINK_APPROVE_ROW = line({
  id: "h-link-ok",
  taskId: "task-1",
  fromStatus: A5,
  toStatus: A5,
  outcome: "SKIPPED",
  skipReason: "ALREADY_IN_STATE",
  trigger: "CLIENT_APPROVE",
  actorType: "CLIENT",
  actorName: "Client Co",
  assetId: "asset-1",
  versionId: "v-2",
  versionNumber: 2,
  createdAt: "2026-10-10T03:00:00Z",
})

describe("the client decision trace (WP3.G)", () => {
  it("reads a client decision only from the row's own trigger, switch and target", () => {
    expect(clientDecisionOf(PORTAL_APPROVE)).toEqual({ decision: "APPROVED", channel: "PORTAL" })
    expect(clientDecisionOf(PORTAL_CHANGES)).toEqual({ decision: "CHANGES_REQUESTED", channel: "PORTAL" })
    expect(clientDecisionOf(LINK_APPROVE_ROW)).toEqual({ decision: "APPROVED", channel: "REVIEW_LINK" })
    expect(clientDecisionOf(ENTRIES[4])).toEqual({ decision: "CHANGES_REQUESTED", channel: "REVIEW_LINK" })
    // C2 off on the portal: no move, still the client's request.
    const c2Off = line({ ...PORTAL_CHANGES, outcome: "SKIPPED", skipReason: "SWITCH_OFF" })
    expect(clientDecisionOf(c2Off)).toEqual({ decision: "CHANGES_REQUESTED", channel: "PORTAL" })
  })

  it("never calls a system move, a team move or an unknown portal row a client decision", () => {
    // T2's reopen acts on the client's comments; it is the system's move.
    expect(clientDecisionOf(ENTRIES[2])).toBeNull()
    // The team's own send.
    expect(clientDecisionOf(ENTRIES[1])).toBeNull()
    // A portal row that is neither of the two shapes ClientDecisionServiceImpl writes is not guessed.
    expect(clientDecisionOf({ ...PORTAL_APPROVE, toStatus: "Hoàn tất" })).toBeNull()
    expect(clientDecisionOf({ ...PORTAL_APPROVE, switchCode: "T1" })).toBeNull()
    // Someone other than the client.
    expect(clientDecisionOf({ ...PORTAL_APPROVE, actorType: "USER" })).toBeNull()
    expect(clientDecisionOf({ ...LINK_APPROVE_ROW, actorType: "SYSTEM" })).toBeNull()
  })

  it("adds the portal's decisions to the cut's list, dated by their own history row, with no version invented", () => {
    const events = buildHistory([...ENTRIES, PORTAL_CHANGES, PORTAL_APPROVE], [], () => null)
    expect(events.map((e) => e.id)).toEqual(["a-sent", "a-changes", "h-portal-changes", "h-portal-ok"])

    const changes = events[2]
    expect(changes.title).toBe("Changes requested by client")
    expect(changes.detail).toBe("Client portal")
    expect(changes.at).toBe("2026-10-08T05:00:00Z")
    expect(changes.who).toBe("Northstar")

    const approved = events[3]
    expect(approved.title).toBe("Approved by client")
    expect(approved.detail).toBe("Client portal")
    expect(approved.at).toBe("2026-10-09T03:00:00Z")
  })

  it("names the review link's decisions with the version they were made on, once each", () => {
    const approvedOnLink = line({
      id: "a-ok",
      type: "GUEST_DECISION_APPROVED",
      guestName: "Client Co",
      actorType: "CLIENT",
      versionId: "v-2",
      versionNumber: 2,
      createdAt: "2026-10-10T03:00:00Z",
    })
    const events = buildHistory([...ENTRIES, approvedOnLink, LINK_APPROVE_ROW], [], () => null)
    // The link's status rows (h-click, h-link-ok) stay in the status history: the activity already holds each decision.
    expect(events.map((e) => e.id)).toEqual(["a-sent", "a-changes", "a-ok"])
    expect(events[0].title).toBe("Sent to client")
    expect(events[1].title).toBe("Changes requested by client")
    expect(events[1].detail).toBe("Version 1 · Review link")
    expect(events[2].title).toBe("Approved by client")
    expect(events[2].detail).toBe("Version 2 · Review link")
    expect(events[2].who).toBe("Client Co")
  })

  it("a portal decision with no client name still names the client, never 'automatic'", () => {
    const events = buildHistory([ENTRIES[0], { ...PORTAL_APPROVE, actorName: null }], [], () => null)
    expect(events.map((e) => e.id)).toEqual(["a-sent", "h-portal-ok"])
    expect(events[1].who).toBe("Client")
  })

  it("a cut never sent, or made after the decision, carries no portal decision in its version list", () => {
    // The server reads the task-level rows into every cut's history (findForAsset: assetId = cut OR null).
    const upload: ReviewAssetVersionItem = {
      id: "v-b1",
      versionNumber: 1,
      fileName: "teaser.mp4",
      uploaderId: "editor-1",
      createdAt: "2026-10-10T01:00:00Z",
    } as ReviewAssetVersionItem
    // Never sent: no TASK_SENT_TO_CLIENT line of its own.
    expect(buildHistory([PORTAL_CHANGES, PORTAL_APPROVE], [upload], () => null).map((e) => e.id)).toEqual(["version:v-b1"])
    // Sent after both decisions: they were about what the client saw before this cut went out.
    const lateSend = line({ ...ENTRIES[0], id: "b-sent", createdAt: "2026-10-10T02:00:00Z" })
    expect(buildHistory([PORTAL_CHANGES, PORTAL_APPROVE, lateSend], [upload], () => null).map((e) => e.id)).toEqual([
      "version:v-b1",
      "b-sent",
    ])
    // Sent between them: only the later decision is about it.
    const midSend = line({ ...ENTRIES[0], id: "b-sent", createdAt: "2026-10-08T06:00:00Z" })
    expect(buildHistory([PORTAL_CHANGES, PORTAL_APPROVE, midSend], [], () => null).map((e) => e.id)).toEqual([
      "b-sent",
      "h-portal-ok",
    ])
    // The task's status history still holds every portal row: only the cut's version list is narrowed.
    expect(taskStatusRows([PORTAL_CHANGES, PORTAL_APPROVE]).map((r) => r.id)).toEqual(["h-portal-changes", "h-portal-ok"])
  })

  it("prints the trace with each moment in Vietnam time, like the status history above it", () => {
    render(
      <ReviewHistory
        entries={[ENTRIES[0], ENTRIES[3], PORTAL_APPROVE]}
        versions={[]}
        nameOf={(id) => (id === "admin-1" ? "An Nguyen" : null)}
        loading={false}
        error={null}
        onRetry={() => {}}
      />
    )
    const items = screen.getAllByRole("listitem")
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent("Sent to client")
    expect(items[0]).toHaveTextContent(`${formatVietnamTime("2026-10-08T02:00:00Z")} · An Nguyen`)
    expect(items[1]).toHaveTextContent("Changes requested by client")
    expect(items[1]).toHaveTextContent("Version 1 · Review link")
    expect(items[1]).toHaveTextContent(`${formatVietnamTime("2026-10-08T02:40:00Z")} · Client Co`)
    expect(items[2]).toHaveTextContent("Approved by client")
    expect(items[2]).toHaveTextContent("Client portal")
    expect(items[2]).toHaveTextContent(`${formatVietnamTime("2026-10-09T03:00:00Z")} · Northstar`)
    expect(items[2].querySelector("time")).toHaveAttribute("datetime", "2026-10-09T03:00:00Z")
  })
})

describe("ReviewHistory (the cut's uploads and decisions)", () => {
  it("prints the empty line and no explanatory footer — that moved to the heading's (?) in the player", () => {
    render(<ReviewHistory entries={[]} versions={[]} nameOf={() => null} loading={false} error={null} onRetry={() => {}} />)
    expect(screen.getByText("Nothing yet — uploads and decisions on this cut show up here.")).toBeVisible()
    expect(screen.queryByText(/Only what changed the work's state/)).not.toBeInTheDocument()
  })
})
