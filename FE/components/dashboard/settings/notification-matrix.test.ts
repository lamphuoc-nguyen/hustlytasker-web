import { describe, expect, it } from "vitest"

import type { AgencyNotificationCell, AgencyNotificationChannel, AgencyNotificationEvent } from "@/lib/api"
import { matrixRows, switchableCells } from "./notification-matrix"

function cell(
  event: AgencyNotificationEvent,
  channel: AgencyNotificationChannel,
  over: Partial<AgencyNotificationCell> = {},
): AgencyNotificationCell {
  return { event, channel, available: true, enabled: true, locked: false, ...over }
}

describe("matrixRows", () => {
  it("shows only events the backend sent, grouped in a fixed order", () => {
    const rows = matrixRows([
      cell("TASK_COMPLETED", "EMAIL"),
      cell("TASK_ASSIGNED", "EMAIL"),
      cell("TASK_STARTED", "IN_APP"),
    ])
    expect(rows.map((r) => r.event)).toEqual(["TASK_ASSIGNED", "TASK_STARTED", "TASK_COMPLETED"])
    expect(rows.map((r) => r.group)).toEqual(["Assignment", "Assignment", "Delivery"])
  })

  it("marks a row locked from its cells", () => {
    const rows = matrixRows([
      cell("TASK_OVERDUE", "EMAIL", { locked: true }),
      cell("TASK_OVERDUE", "SLACK", { locked: true, available: false, enabled: false }),
      cell("TASK_ASSIGNED", "EMAIL"),
    ])
    expect(rows.find((r) => r.event === "TASK_OVERDUE")?.locked).toBe(true)
    expect(rows.find((r) => r.event === "TASK_ASSIGNED")?.locked).toBe(false)
  })

  it("lists the four new rows with readable labels", () => {
    const rows = matrixRows([
      cell("TASK_STARTED", "IN_APP"),
      cell("VERSION_READY", "IN_APP"),
      cell("VERSION_FAILED", "IN_APP", { locked: true }),
      cell("TASK_IDLE_REMINDER", "EMAIL", { locked: true }),
    ])
    expect(rows.map((r) => r.label)).toEqual([
      "Editor started the task",
      "Version ready for review",
      "Version failed processing",
      "Task sitting still",
    ])
  })

  it("keeps an event newer than the label list, at the end under Other", () => {
    const rows = matrixRows([
      cell("BRAND_NEW_EVENT" as AgencyNotificationEvent, "EMAIL"),
      cell("TASK_ASSIGNED", "EMAIL"),
    ])
    expect(rows.at(-1)).toMatchObject({ event: "BRAND_NEW_EVENT", label: "Brand new event", group: "Other" })
  })
})

describe("switchableCells", () => {
  it("leaves out locked cells and cells with no send, so a save never includes them", () => {
    const cells = [
      cell("TASK_ASSIGNED", "EMAIL"),
      cell("TASK_ASSIGNED", "SLACK", { available: false, enabled: false }),
      cell("TASK_OVERDUE", "EMAIL", { locked: true }),
      cell("DEADLINE_REMINDER", "IN_APP", { locked: true }),
    ]
    expect(switchableCells(cells).map((c) => `${c.event}|${c.channel}`)).toEqual(["TASK_ASSIGNED|EMAIL"])
  })
})
