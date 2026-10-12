import { describe, expect, it } from "vitest"

import type { TaskStatusHistoryResponse } from "@/lib/api"
import {
  actorLabel,
  formatStatusHistoryRow,
  formatVietnamTime,
  historyReasonLabel,
  skipReasonLabel,
  statusLabel,
  switchLabel,
  triggerLabel,
} from "@/components/dashboard/task-view/status-history-format"

function row(overrides: Partial<TaskStatusHistoryResponse> = {}): TaskStatusHistoryResponse {
  return {
    id: "h1",
    taskId: "t1",
    fromStatus: "Đang thực hiện",
    toStatus: "Đã nộp video (nội bộ)",
    outcome: "CHANGED",
    skipReason: null,
    trigger: "VIDEO_READY",
    switchCode: "C1",
    actorType: "SYSTEM",
    actorUserId: null,
    actorName: null,
    actorEmail: null,
    assetId: "a1",
    versionId: "v1",
    versionNumber: 3,
    reason: null,
    // The API client turns the server's zone-less moment into UTC: 07:35 UTC is 14:35 in Vietnam.
    createdAt: "2026-10-08T07:35:00Z",
    ...overrides,
  }
}

describe("historyReasonLabel", () => {
  it("puts the automations' codes in words", () => {
    expect(historyReasonLabel("readyBeforeStart")).toBe("Cut uploaded before Start")
    expect(historyReasonLabel("revokeClientExposureOnNewVersion")).toBe("A new cut took back the client link")
    expect(historyReasonLabel("deadlinePassedBeforeStart")).toBe("Deadline passed before Start")
    expect(historyReasonLabel("notSentToClient")).toBe("The task was never sent to the client")
    expect(historyReasonLabel("sentWithEveryOutput")).toBe("Sent with every output")
    expect(historyReasonLabel("rolledOverFrom:2f6c1d9e-1111-4c2b-9a77-0d3e5b6a7c88")).toBe("Copied from last month")
  })

  it("reads 'code: words' as the words, and drops an exception name", () => {
    expect(
      historyReasonLabel(
        "revokeClientExposureOnNewVersion: the client link was taken back, and T3 moved the fix on to Client feedback fixed instead of Submitted for review."
      )
    ).toBe(
      "The client link was taken back, and T3 moved the fix on to Client feedback fixed instead of Submitted for review."
    )
    expect(historyReasonLabel("advanceParentOnOutputsApproved: IllegalStateException")).toBe("Every output was approved")
  })

  it("shows free text as written, and hides a code it doesn't know", () => {
    expect(historyReasonLabel("Auto: reopened after new feedback (last client comment 09:05, fired 09:35)")).toBe(
      "Auto: reopened after new feedback (last client comment 09:05, fired 09:35)"
    )
    expect(historyReasonLabel("Client requested changes on the portal")).toBe("Client requested changes on the portal")
    expect(historyReasonLabel("someNewMachineCode")).toBeNull()
    expect(historyReasonLabel("someNewMachineCode: Boom")).toBeNull()
    expect(historyReasonLabel("   ")).toBeNull()
    expect(historyReasonLabel(null)).toBeNull()
  })

  it("is what a formatted row carries", () => {
    expect(formatStatusHistoryRow(row({ reason: "moveToReviewWhenReady" })).reason).toBe("A new cut was ready")
  })
})

describe("statusLabel", () => {
  it("uses the English labels, legacy spellings included", () => {
    expect(statusLabel("Đã nộp video (nội bộ)")).toBe("Submitted for review")
    expect(statusLabel("Quá hạn")).toBe("Overdue")
    expect(statusLabel("Đã nhận task")).toBe("Assigned")
    expect(statusLabel("Đã hủy")).toBe("Cancelled")
    expect(statusLabel("Something new")).toBe("Something new")
    expect(statusLabel(null)).toBe("—")
  })
})

describe("code labels", () => {
  it("names every skip reason in plain English", () => {
    expect(skipReasonLabel("TASK_CLOSED")).toBe("Task closed")
    expect(skipReasonLabel("NOT_A_VALID_PREDECESSOR")).toBe("Not a valid previous step")
    expect(skipReasonLabel("LOST_OPTIMISTIC_LOCK")).toBe("Someone else changed it first")
    expect(skipReasonLabel("VERSION_TRASHED")).toBe("Version trashed")
    expect(skipReasonLabel("SWITCH_OFF")).toBe("Switch off")
    expect(skipReasonLabel("NOT_PERMITTED")).toBe("Not permitted")
    expect(skipReasonLabel("ALREADY_IN_STATE")).toBe("Already there")
    expect(skipReasonLabel(null)).toBeNull()
  })

  it("names the sources, and humanizes a code it doesn't know", () => {
    expect(triggerLabel("VIDEO_READY")).toBe("Video ready")
    expect(triggerLabel("CLIENT_SILENCE")).toBe("Client quiet for 30 min")
    expect(triggerLabel("CRON_DEADLINE")).toBe("Deadline check")
    expect(triggerLabel("DRAG")).toBe("Drag")
    expect(triggerLabel("BULK")).toBe("Bulk")
    expect(triggerLabel("BRAND_NEW_SOURCE")).toBe("Brand new source")
    expect(triggerLabel(null)).toBeNull()
  })

  it("puts the switch's settings name next to its code", () => {
    expect(switchLabel("C1")).toBe("C1 · Move to review when a cut is ready")
    expect(switchLabel("T2")).toBe("T2 · Reopen after new feedback")
    expect(switchLabel("T5")).toBe("T5 · Remind when a task sits still")
    expect(switchLabel("ALWAYS_ON")).toBe("Always on")
    expect(switchLabel(null)).toBeNull()
    expect(switchLabel("X9")).toBe("X9")
  })
})

describe("actorLabel", () => {
  it("says who: a person with their email, the client, the system or an AI", () => {
    expect(actorLabel({ actorType: "USER", actorName: "Linh", actorEmail: "linh@agency.vn" })).toBe(
      "Linh (linh@agency.vn)"
    )
    expect(actorLabel({ actorType: "USER", actorName: "Linh", actorEmail: null })).toBe("Linh")
    expect(actorLabel({ actorType: "USER", actorName: null, actorEmail: null })).toBe("A team member")
    expect(actorLabel({ actorType: "CLIENT", actorName: "Jane", actorEmail: null })).toBe("Client · Jane")
    expect(actorLabel({ actorType: "CLIENT", actorName: null, actorEmail: null })).toBe("Client")
    expect(actorLabel({ actorType: "SYSTEM", actorName: "ignored", actorEmail: null })).toBe("System")
    expect(actorLabel({ actorType: "AI", actorName: "Minh", actorEmail: null })).toBe("AI for Minh")
  })
})

describe("formatVietnamTime", () => {
  it("writes the moment in Vietnam time", () => {
    expect(formatVietnamTime("2026-10-08T07:35:00Z")).toBe("8 Oct 2026, 14:35")
    // Past midnight in Vietnam is still the previous day in UTC.
    expect(formatVietnamTime("2026-10-08T18:05:00Z")).toBe("9 Oct 2026, 01:05")
    expect(formatVietnamTime(null)).toBe("—")
  })
})

describe("formatStatusHistoryRow", () => {
  it("formats a changed automation row", () => {
    const view = formatStatusHistoryRow(row())
    expect(view).toMatchObject({
      from: "In progress",
      to: "Submitted for review",
      changed: true,
      outcome: "Changed",
      skipReason: null,
      who: "System",
      source: "Video ready",
      switchName: "C1 · Move to review when a cut is ready",
      version: "v3",
      time: "8 Oct 2026, 14:35",
    })
    expect(view.summary).toBe(
      "Changed: In progress to Submitted for review, by System, source: Video ready, switch: C1 · Move to review when a cut is ready, version v3, 8 Oct 2026, 14:35"
    )
  })

  it("formats a skipped row with its reason", () => {
    const view = formatStatusHistoryRow(
      row({
        fromStatus: "Đã gửi video (khách)",
        toStatus: "Đã nhận feedback (khách)",
        outcome: "SKIPPED",
        skipReason: "SWITCH_OFF",
        trigger: "CLIENT_REQUEST_CHANGES",
        switchCode: "C2",
        actorType: "CLIENT",
        actorName: "Jane",
        versionNumber: null,
      })
    )
    expect(view.changed).toBe(false)
    expect(view.outcome).toBe("Skipped")
    expect(view.skipReason).toBe("Switch off")
    expect(view.who).toBe("Client · Jane")
    expect(view.version).toBeNull()
    expect(view.summary.startsWith("Skipped: Sent to client to Client requested changes (Switch off)")).toBe(true)
  })

  it("formats a manual move and the first row of a task", () => {
    const manual = formatStatusHistoryRow(
      row({ trigger: "DRAG", switchCode: null, actorType: "USER", actorName: "Linh", versionNumber: null, reason: "  " })
    )
    expect(manual.source).toBe("Drag")
    expect(manual.switchName).toBeNull()
    expect(manual.reason).toBeNull()

    const created = formatStatusHistoryRow(row({ fromStatus: null, toStatus: "Đang đợi giao" }))
    expect(created.from).toBeNull()
    expect(created.summary.startsWith("Changed: Created as Waiting to assign")).toBe(true)
  })

  it("keeps a skipped row readable when the server sent no reason", () => {
    expect(formatStatusHistoryRow(row({ outcome: "SKIPPED", skipReason: null })).skipReason).toBe("No reason given")
  })
})
