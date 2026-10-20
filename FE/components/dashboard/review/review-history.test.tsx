import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ReviewAssetVersionItem, ReviewStatusHistoryEntry } from "@/lib/api"
import ReviewHistory, {
  activityLines,
  buildHistory,
  isTaskStatusLine,
  standingApprovalAt,
  taskStatusRows,
} from "@/components/dashboard/review/review-history"
import { formatStatusHistoryRow } from "@/components/dashboard/task-view/status-history-format"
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

describe("ReviewHistory (the cut's uploads and decisions)", () => {
  it("prints the empty line and no explanatory footer — that moved to the heading's (?) in the player", () => {
    render(<ReviewHistory entries={[]} versions={[]} nameOf={() => null} loading={false} error={null} onRetry={() => {}} />)
    expect(screen.getByText("Nothing yet — uploads and decisions on this cut show up here.")).toBeVisible()
    expect(screen.queryByText(/Only what changed the work's state/)).not.toBeInTheDocument()
  })
})
