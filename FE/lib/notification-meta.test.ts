import { describe, expect, it } from "vitest"
import { Clock, ClockAlert, TriangleAlert } from "lucide-react"
import { DEFAULT_NOTIFICATION_META, getNotificationMeta, notificationHref } from "@/lib/notification-meta"
import { NOTIFICATION_TYPES } from "@/lib/api/types"

describe("notification meta — status automation v2", () => {
  it("knows the two new types", () => {
    expect(NOTIFICATION_TYPES).toContain("VIDEO_VERSION_FAILED")
    expect(NOTIFICATION_TYPES).toContain("TASK_IDLE_REMINDER")
  })

  it("shows a failed cut as an error", () => {
    const meta = getNotificationMeta("VIDEO_VERSION_FAILED")
    expect(meta).not.toBe(DEFAULT_NOTIFICATION_META)
    expect(meta.icon).toBe(TriangleAlert)
    expect(meta.className).toContain("text-destructive")
  })

  it("shows an idle reminder as a clock in amber", () => {
    const meta = getNotificationMeta("TASK_IDLE_REMINDER")
    expect(meta.icon).toBe(ClockAlert)
    expect(meta.className).toContain("amber")
  })

  it("shows the 1-hour deadline reminder like the 24-hour one", () => {
    expect(NOTIFICATION_TYPES).toContain("TASK_DEADLINE_IMMINENT")
    const meta = getNotificationMeta("TASK_DEADLINE_IMMINENT")
    expect(meta).toBe(getNotificationMeta("TASK_DEADLINE_APPROACHING"))
    expect(meta.icon).toBe(Clock)
    expect(meta.className).toContain("amber")
  })

  it("opens the task, like every task notice", () => {
    expect(notificationHref({ taskId: "task-1", link: null })).toBe("/dashboard/tasks/task-1")
  })
})
