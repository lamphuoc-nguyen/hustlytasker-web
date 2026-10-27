import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import type { TaskStatusHistoryResponse } from "@/lib/api"
import {
  SKIPPED_TONE,
  StatusHistorySection,
  traceRowView,
} from "@/components/dashboard/task-view/task-status-history"

describe("Status history (spec §14) — the player's History tab block", () => {
  it("keeps the heading and the empty headline; their explanations wait behind a (?) each", () => {
    render(<StatusHistorySection rows={[]} loading={false} error={null} onRetry={() => {}} />)

    expect(screen.getByRole("heading", { name: "Status history" })).toBeVisible()
    // Unchanged by WP3.G: a review-link decision on an older version is on the cut's list only (no task row), so the
    // tip claims no "every client decision".
    const about = "Every move of the task and every automation that was skipped, newest first. Vietnam time."
    expect(screen.getByRole("button", { name: "About Status history" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()

    expect(screen.getByText("No status changes yet")).toBeVisible()
    // WP3.D: the design system's Empty.
    expect(screen.getByText("No status changes yet").closest('[data-slot="empty"]')).not.toBeNull()
    const empty =
      "Every move of this task — by a person or an automation, and every automation that was skipped — shows up here."
    expect(screen.getByRole("button", { name: "About status changes" })).toHaveAccessibleDescription(empty)
    expect(screen.getByText(empty)).not.toBeVisible()
  })

  it("an error stays printed with its Retry", () => {
    render(<StatusHistorySection rows={[]} loading={false} error="Couldn't load the status history." onRetry={() => {}} />)
    expect(screen.getByText("Couldn't load the status history.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible()
  })
})

// ─── WP3.G: the client decision trace ────────────────────────────────────────

const A2 = "Đã nộp video (nội bộ)"
const A5 = "Đã gửi video (khách)"
const A6 = "Đã nhận feedback (khách)"

function row(overrides: Partial<TaskStatusHistoryResponse>): TaskStatusHistoryResponse {
  return {
    id: "r-1",
    taskId: "task-1",
    fromStatus: A2,
    toStatus: A5,
    outcome: "CHANGED",
    skipReason: null,
    trigger: "MANUAL",
    switchCode: null,
    actorType: "USER",
    actorUserId: "admin-1",
    actorName: "An",
    actorEmail: null,
    assetId: null,
    versionId: null,
    versionNumber: null,
    reason: null,
    createdAt: "2026-10-08T02:00:00Z",
    ...overrides,
  }
}

/** The rows the server writes for one client round, oldest first (as the endpoint returns them). */
const SEND = row({ id: "send", trigger: "GUIDED_BUTTON", createdAt: "2026-10-08T02:00:00Z" })
/** /r/ Request changes with C2 on (TaskSyncServiceImpl.guestRow): the cut and version on the row. */
const LINK_CHANGES = row({
  id: "link-changes",
  fromStatus: A5,
  toStatus: A6,
  trigger: "CLIENT_REQUEST_CHANGES",
  switchCode: "C2",
  actorType: "CLIENT",
  actorUserId: null,
  actorName: "Client Co",
  assetId: "asset-1",
  versionId: "v-1",
  versionNumber: 1,
  createdAt: "2026-10-08T03:00:00Z",
})
/** T2's reopen: the system acting on comments — not a decision. */
const T2_REOPEN = row({
  id: "t2",
  fromStatus: A5,
  toStatus: A6,
  trigger: "CLIENT_SILENCE",
  switchCode: "T2",
  actorType: "SYSTEM",
  actorUserId: null,
  actorName: null,
  createdAt: "2026-10-08T03:30:00Z",
})
/** Portal Approve (ClientDecisionServiceImpl.approveDeliverable): V8 never moves the task, so the row is skipped. */
const PORTAL_APPROVE = row({
  id: "portal-ok",
  fromStatus: A5,
  toStatus: A5,
  outcome: "SKIPPED",
  skipReason: "ALREADY_IN_STATE",
  trigger: "PORTAL",
  actorType: "CLIENT",
  actorUserId: null,
  actorName: "Northstar",
  reason: "Client approved on the portal. Stays at Sent to client until an admin marks it Completed.",
  createdAt: "2026-10-09T03:00:00Z",
})

describe("the client decision trace in the status history (WP3.G)", () => {
  it("heads each client decision with what was decided and names the channel as its source", () => {
    render(
      <StatusHistorySection rows={[SEND, LINK_CHANGES, T2_REOPEN, PORTAL_APPROVE]} loading={false} error={null} onRetry={() => {}} />
    )
    const items = screen.getByRole("list", { name: "Status history, newest first" }).querySelectorAll("li")
    expect(items).toHaveLength(4)

    // Newest first: the portal approval, T2, the link's request, the send.
    const [approval, reopen, request, send] = Array.from(items)
    expect(approval).toHaveAttribute("data-client-decision", "APPROVED")
    expect(approval).toHaveTextContent("Approved by client")
    // The approval's move line stays true: skipped, already there — the headline says what happened.
    expect(approval).toHaveTextContent("Skipped")
    expect(approval).toHaveTextContent("Already there")
    expect(approval).toHaveTextContent("Client · Northstar · Client portal")

    expect(request).toHaveAttribute("data-client-decision", "CHANGES_REQUESTED")
    expect(request).toHaveTextContent("Changes requested by client")
    expect(request).toHaveTextContent("Client · Client Co · Review link · C2 · Move task when the client requests changes · v1")
    // The trigger's own words ("Client requested changes") give way to the channel: the headline already says it.
    expect(request).not.toHaveTextContent("source: Client requested changes")

    expect(reopen).not.toHaveAttribute("data-client-decision")
    expect(reopen).not.toHaveTextContent("by client")
    expect(send).not.toHaveAttribute("data-client-decision")
    expect(send).toHaveTextContent("Sent to client")
    // The send is marked in the trace by its icon.
    expect(send.querySelector("svg.lucide-send")).not.toBeNull()
  })

  it("a screen reader hears the decision first", () => {
    const view = traceRowView(PORTAL_APPROVE)
    expect(view.summary).toMatch(/^Approved by client \(Client portal\)\. Skipped: Sent to client to Sent to client/)
    expect(traceRowView(LINK_CHANGES).summary).toMatch(/^Changes requested by client \(Review link\)\. Changed:/)
    expect(traceRowView(SEND).summary).toMatch(/^Changed: Submitted for review to Sent to client/)
  })

  it("only a real move into Sent to client counts as a send", () => {
    expect(traceRowView(SEND).sent).toBe(true)
    expect(traceRowView(PORTAL_APPROVE).sent).toBe(false)
    expect(traceRowView(row({ id: "skip", outcome: "SKIPPED", skipReason: "SWITCH_OFF" })).sent).toBe(false)
  })

  it("prints the time, the outcome and the skip reason at 12 px or more", () => {
    render(<StatusHistorySection rows={[PORTAL_APPROVE]} loading={false} error={null} onRetry={() => {}} />)
    const item = screen.getByRole("list", { name: "Status history, newest first" }).querySelector("li")!
    expect(item.innerHTML).not.toMatch(/text-\[(9|10|11)px\]/)
    expect(screen.getByText("Skipped")).toHaveClass("text-xs")
    expect(screen.getByText("Already there")).toHaveClass("text-xs", "text-amber-800", "dark:text-amber-300")
  })
})

/**
 * The skipped tone over the surfaces the history sits on, in light AND dark (E7 method, as lib/constants/task.contrast.test.ts):
 * the tint `bg-amber-500/10` composited over the surface, the text over that fill. Palette: Tailwind 4.3.3 theme.css;
 * tokens: app/globals.css.
 */
describe("the skipped tone's contrast", () => {
  const PALETTE: Record<string, string> = {
    "amber-300": "#ffd230",
    "amber-500": "#fe9a00",
    "amber-700": "#bb4d00",
    "amber-800": "#973c00",
  }
  const SURFACES = {
    light: { background: "#f2f1eb", card: "#faf9f4", popover: "#ffffff" },
    dark: { background: "#000000", card: "#171816", popover: "#262624" },
  }

  type RGB = [number, number, number]
  const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
  const over = (top: RGB, alpha: number, under: RGB): RGB => top.map((c, i) => c * alpha + under[i] * (1 - alpha)) as RGB
  const luminance = ([r, g, b]: RGB) => {
    const lin = (c: number) => {
      const s = c / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  }
  const ratio = (a: RGB, b: RGB) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  function shade(theme: "light" | "dark"): string {
    const cls = SKIPPED_TONE.split(" ").find((c) => (theme === "dark" ? c.startsWith("dark:text-") : c.startsWith("text-")))
    const key = cls!.replace("dark:", "").replace("text-", "")
    expect(PALETTE[key], `palette value for ${key}`).toBeDefined()
    return PALETTE[key]
  }

  for (const theme of ["light", "dark"] as const) {
    for (const [surface, hex] of Object.entries(SURFACES[theme])) {
      it(`${theme}: the chip text is >= 4.5:1 on its tint over the ${surface}`, () => {
        const fill = over(rgb(PALETTE["amber-500"]), 0.1, rgb(hex))
        expect(ratio(rgb(shade(theme)), fill)).toBeGreaterThanOrEqual(4.5)
      })
      it(`${theme}: the skip reason is >= 4.5:1 on the ${surface}`, () => {
        expect(ratio(rgb(shade(theme)), rgb(hex))).toBeGreaterThanOrEqual(4.5)
      })
    }
  }

  it("the old light shade (-700) fails on its tint over the card — the reason for -800", () => {
    const fill = over(rgb(PALETTE["amber-500"]), 0.1, rgb(SURFACES.light.card))
    expect(ratio(rgb(PALETTE["amber-700"]), fill)).toBeLessThan(4.5)
  })
})
