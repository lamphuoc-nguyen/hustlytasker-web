import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, NotificationPreferenceResponse } from "@/lib/api"
import { getNotificationPreferences } from "@/lib/api"
import NotificationPreferencesView from "./notification-preferences-view"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): each setting shows its name and control; what it does is in a (?). */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getNotificationPreferences: vi.fn(), updateNotificationPreferences: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const tip = (topic: string) => screen.getByRole("button", { name: `About ${topic}` })

beforeEach(() => {
  vi.mocked(getNotificationPreferences).mockResolvedValue(
    ok<NotificationPreferenceResponse>({
      emailEnabled: true,
      emailDigestMode: "DAILY",
      quietHoursStart: null,
      quietHoursEnd: null,
    })
  )
})

describe("Notification preferences — help tips", () => {
  it("moves every explanation into the (?) after its title", async () => {
    render(<NotificationPreferencesView />)
    const email = await screen.findByRole("switch", { name: "Email notifications" })

    expect(tip("Notification preferences")).toHaveAccessibleDescription(
      "These control your email notifications. In-app notifications (the bell) always come through."
    )
    expect(screen.getByText(/^These control your email notifications\./)).not.toBeVisible()

    // The switch is labelled by its title and keeps the explanation as its description.
    const emailHelp = "Turn off to stop every email — the bell still updates."
    expect(email).toBeChecked()
    expect(email).toHaveAccessibleDescription(emailHelp)
    expect(tip("Email notifications")).toHaveAccessibleDescription(emailHelp)
    expect(screen.getByText(emailHelp)).not.toBeVisible()

    expect(tip("Digest frequency")).toHaveAccessibleDescription("How often we bundle notifications into an email.")
    expect(screen.getByText("How often we bundle notifications into an email.")).not.toBeVisible()
    expect(screen.getByRole("button", { name: "Daily" })).toBeVisible()

    expect(tip("Quiet hours")).toHaveAccessibleDescription(
      "No emails during this window. A start after the end is fine — it wraps past midnight."
    )
    expect(screen.getByText(/^No emails during this window\./)).not.toBeVisible()
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled()
  })

  it("tells which digest frequency is chosen without colour (BUG-S1-021)", async () => {
    render(<NotificationPreferencesView />)
    await screen.findByRole("switch", { name: "Email notifications" })

    const group = screen.getByRole("group", { name: "Digest frequency" })
    expect(group).toBeVisible()
    expect(screen.getByRole("button", { name: "Daily" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: "Realtime" })).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByRole("button", { name: "Hourly" })).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByRole("button", { name: "Off" })).toHaveAttribute("aria-pressed", "false")
  })
})
