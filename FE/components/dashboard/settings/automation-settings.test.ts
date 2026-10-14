import { describe, expect, it } from "vitest"

import type { WorkspaceSettingsResponse } from "@/lib/api"
import {
  IDLE_WAITS,
  automationChanges,
  automationDirty,
  automationDraftFrom,
  automationValid,
  clampIdleDays,
  describeSettingChange,
  idleDaysError,
  idleWaitState,
  parseIdleDays,
  reopenAfterFeedbackState,
} from "./automation-settings"

/** A workspace on the defaults: every automation switch off, T5's kinds of wait on with 1 / 1 / 3 days. */
function settings(overrides: Partial<WorkspaceSettingsResponse> = {}): WorkspaceSettingsResponse {
  return {
    workspaceId: "ws-1",
    extendedEditorPermissions: false,
    supervisorReviewEveryRound: true,
    advanceParentOnOutputsApproved: false,
    reopenAfterClientFeedback: false,
    autoSubmitRevisedVersions: false,
    clientDownloadPolicy: "AFTER_APPROVAL",
    updatedById: null,
    updatedAt: null,
    reopenAfterClientFeedbackEffective: false,
    reopenAfterClientFeedbackSince: null,
    moveToReviewWhenReady: false,
    moveOnClientChanges: false,
    markOverdueAndRemind: false,
    lockStatusForEditors: false,
    remindWhenIdle: false,
    idleManagerReviewEnabled: true,
    idleManagerReviewDays: 1,
    idleEditorFixEnabled: true,
    idleEditorFixDays: 1,
    idleClientEnabled: true,
    idleClientDays: 3,
    monthlyRankCountsAdjustments: false,
    ...overrides,
  }
}

describe("automationDraftFrom", () => {
  it("copies every switch and keeps day counts as text", () => {
    const draft = automationDraftFrom(settings({ moveOnClientChanges: true, idleClientDays: 7 }))
    expect(draft.moveOnClientChanges).toBe(true)
    expect(draft.moveToReviewWhenReady).toBe(false)
    expect(draft.idleClientDays).toBe("7")
    expect(draft.idleManagerReviewDays).toBe("1")
  })

  it("does not carry settings that live on other screens", () => {
    const draft = automationDraftFrom(settings())
    expect(draft).not.toHaveProperty("lockStatusForEditors")
    expect(draft).not.toHaveProperty("extendedEditorPermissions")
    expect(draft).not.toHaveProperty("clientDownloadPolicy")
  })
})

describe("parseIdleDays / idleDaysError", () => {
  it.each([
    ["1", 1],
    ["30", 30],
    [" 7 ", 7],
    ["07", 7],
  ])("accepts %j", (text, days) => {
    expect(parseIdleDays(text)).toBe(days)
    expect(idleDaysError(text)).toBeNull()
  })

  it.each(["", "0", "31", "2.5", "-1", "abc", "1e1", " "])("refuses %j", (text) => {
    expect(parseIdleDays(text)).toBeNull()
    expect(idleDaysError(text)).toBe("Enter a whole number of days from 1 to 30.")
  })
})

describe("clampIdleDays", () => {
  it("pulls numbers into 1-30", () => {
    expect(clampIdleDays("0", 3)).toBe("1")
    expect(clampIdleDays("-4", 3)).toBe("1")
    expect(clampIdleDays("45", 3)).toBe("30")
    expect(clampIdleDays("12", 3)).toBe("12")
  })

  it("rounds to a whole number", () => {
    expect(clampIdleDays("2.4", 3)).toBe("2")
    expect(clampIdleDays("2.5", 3)).toBe("3")
  })

  it("goes back to the saved count when there is no number", () => {
    expect(clampIdleDays("", 3)).toBe("3")
    expect(clampIdleDays("  ", 1)).toBe("1")
    expect(clampIdleDays("abc", 5)).toBe("5")
  })
})

describe("automationDirty / automationValid / automationChanges", () => {
  it("is clean right after loading", () => {
    const saved = settings()
    const draft = automationDraftFrom(saved)
    expect(automationDirty(saved, draft)).toBe(false)
    expect(automationChanges(saved, draft)).toEqual({})
  })

  it("sends only what changed, all in one save (AC47)", () => {
    const saved = settings()
    const draft = {
      ...automationDraftFrom(saved),
      moveToReviewWhenReady: true,
      advanceParentOnOutputsApproved: true,
      remindWhenIdle: true,
      idleClientDays: "5",
    }
    expect(automationDirty(saved, draft)).toBe(true)
    expect(automationChanges(saved, draft)).toEqual({
      moveToReviewWhenReady: true,
      advanceParentOnOutputsApproved: true,
      remindWhenIdle: true,
      idleClientDays: 5,
    })
  })

  it("treats a switch turned on and off again as no change (Cancel-equivalent, AC48)", () => {
    const saved = settings({ autoSubmitRevisedVersions: true })
    const draft = { ...automationDraftFrom(saved), autoSubmitRevisedVersions: true }
    expect(automationDirty(saved, draft)).toBe(false)
  })

  it("treats a re-typed equal day count as no change", () => {
    const saved = settings({ idleClientDays: 7 })
    const draft = { ...automationDraftFrom(saved), idleClientDays: "07" }
    expect(automationDirty(saved, draft)).toBe(false)
    expect(automationChanges(saved, draft)).toEqual({})
  })

  it("won't build a save while a day count is invalid (1520)", () => {
    const saved = settings()
    const draft = { ...automationDraftFrom(saved), moveOnClientChanges: true, idleEditorFixDays: "" }
    expect(automationDirty(saved, draft)).toBe(true)
    expect(automationValid(draft)).toBe(false)
    expect(automationChanges(saved, draft)).toBeNull()
  })

  it("never sends settings owned by Team permissions or Client portal", () => {
    const saved = settings()
    const draft = { ...automationDraftFrom(saved), markOverdueAndRemind: true }
    const changes = automationChanges(saved, draft)!
    expect(Object.keys(changes)).toEqual(["markOverdueAndRemind"])
  })
})

describe("reopenAfterFeedbackState (T2 needs C2, AC34)", () => {
  it("is greyed while C2 is off", () => {
    const saved = settings()
    expect(reopenAfterFeedbackState(saved, automationDraftFrom(saved)).greyed).toBe(true)
  })

  it("un-greys as soon as C2 is switched on in the draft", () => {
    const saved = settings()
    const draft = { ...automationDraftFrom(saved), moveOnClientChanges: true }
    expect(reopenAfterFeedbackState(saved, draft)).toEqual({ greyed: false, inactive: false })
  })

  it("uses the server's effective flag for the saved state", () => {
    const saved = settings({ reopenAfterClientFeedback: true, reopenAfterClientFeedbackEffective: false })
    expect(reopenAfterFeedbackState(saved, automationDraftFrom(saved))).toEqual({ greyed: true, inactive: true })

    const working = settings({
      reopenAfterClientFeedback: true,
      moveOnClientChanges: true,
      reopenAfterClientFeedbackEffective: true,
    })
    expect(reopenAfterFeedbackState(working, automationDraftFrom(working))).toEqual({ greyed: false, inactive: false })
  })

  it("follows the draft once C2 or T2 is edited", () => {
    const saved = settings({
      reopenAfterClientFeedback: true,
      moveOnClientChanges: true,
      reopenAfterClientFeedbackEffective: true,
    })
    const draft = { ...automationDraftFrom(saved), moveOnClientChanges: false }
    expect(reopenAfterFeedbackState(saved, draft)).toEqual({ greyed: true, inactive: true })
  })

  it("is not inactive when T2 is off", () => {
    const saved = settings()
    expect(reopenAfterFeedbackState(saved, automationDraftFrom(saved)).inactive).toBe(false)
  })
})

describe("idleWaitState (T5)", () => {
  const managerWait = IDLE_WAITS[0]

  it("locks every kind of wait while T5 is off", () => {
    const draft = automationDraftFrom(settings())
    expect(idleWaitState(draft, managerWait)).toEqual({ switchDisabled: true, daysDisabled: true })
  })

  it("lets a kind of wait be set once T5 is on", () => {
    const draft = automationDraftFrom(settings({ remindWhenIdle: true }))
    expect(idleWaitState(draft, managerWait)).toEqual({ switchDisabled: false, daysDisabled: false })
  })

  it("keeps the day count locked while that kind of wait is off", () => {
    const draft = automationDraftFrom(settings({ remindWhenIdle: true, idleManagerReviewEnabled: false }))
    expect(idleWaitState(draft, managerWait)).toEqual({ switchDisabled: false, daysDisabled: true })
  })

  it("lists the three kinds of wait in the spec's order", () => {
    expect(IDLE_WAITS.map((w) => w.title)).toEqual([
      "Waiting for manager review",
      "Waiting for editor to fix",
      "Waiting for client",
    ])
  })
})

describe("describeSettingChange (audit log)", () => {
  const row = (setting: string, value: unknown, code?: string) =>
    JSON.stringify(code ? { switch: code, setting, value } : { setting, value })

  it("names a switch and its from → to", () => {
    expect(describeSettingChange(row("moveToReviewWhenReady", false, "C1"), row("moveToReviewWhenReady", true, "C1"))).toEqual(
      { setting: "Move to review when a cut is ready", from: "Off", to: "On" },
    )
  })

  it("shows day counts as days", () => {
    expect(describeSettingChange(row("idleClientDays", 3, "T5"), row("idleClientDays", 1, "T5"))).toEqual({
      setting: "Reminder · Waiting for client, days",
      from: "3 days",
      to: "1 day",
    })
  })

  it("turns the supervisor rule around, as Team permissions shows it", () => {
    expect(describeSettingChange(row("supervisorReviewEveryRound", true), row("supervisorReviewEveryRound", false))).toEqual({
      setting: "Direct to client after first review",
      from: "Off",
      to: "On",
    })
  })

  it("names the download policy", () => {
    expect(describeSettingChange(row("clientDownloadPolicy", "AFTER_APPROVAL"), row("clientDownloadPolicy", "MANUAL"))).toEqual({
      setting: "Client downloads",
      from: "After approval",
      to: "Manual access",
    })
  })

  it("still reads a row with support's impersonator id in afterData", () => {
    const after = JSON.stringify({ switch: "T4", setting: "lockStatusForEditors", value: true, impersonatorId: "u-9" })
    expect(describeSettingChange(row("lockStatusForEditors", false, "T4"), after)).toEqual({
      setting: "Lock task status for editors",
      from: "Off",
      to: "On",
    })
  })

  it("humanizes a setting newer than the label map", () => {
    expect(describeSettingChange(row("someNewSetting", false), row("someNewSetting", true))?.setting).toBe(
      "Some new setting",
    )
  })

  it("returns null for rows without the data", () => {
    expect(describeSettingChange(null, null)).toBeNull()
    expect(describeSettingChange("not json", "{")).toBeNull()
    expect(describeSettingChange(null, JSON.stringify({ impersonatorId: "u-1" }))).toBeNull()
  })
})
