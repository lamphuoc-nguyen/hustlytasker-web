import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ApiResponse, ProfileSettingsResponse, ProfileTrashResponse } from "@/lib/api"
import { getProfileSettings, getTrashedProfiles } from "@/lib/api"
import { UPLOAD_IMAGE_TYPES_LABEL } from "@/lib/image-upload"
import TeamSettingsView from "./team-settings-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Agency settings prints titles, values and states; upload hints, the
 * colour field's help and what Delete / Deleted agencies mean sit behind a (?) next to their titles.
 */

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" },
    loading: false,
    error: null,
    reload: vi.fn(),
    updateProfile: vi.fn(),
  }),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getProfileSettings: vi.fn(), getTrashedProfiles: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function settings(callerRole: ProfileSettingsResponse["callerRole"]): ProfileSettingsResponse {
  return {
    id: "p-1",
    name: "Northstar Studio",
    bannerUrl: null,
    logoUrl: null,
    portalAccent: null,
    portalTheme: "LIGHT",
    portalShowProjectHeader: true,
    portalHeaderCollapsed: false,
    portalShowAgencyBranding: true,
    status: "ACTIVE",
    deletedAt: null,
    hardDeleteAfter: null,
    createdAt: "2026-01-05T00:00:00",
    callerRole,
  } as ProfileSettingsResponse
}

const tip = (topic: string) => screen.getByRole("button", { name: `About ${topic}` })

beforeEach(() => {
  vi.mocked(getProfileSettings).mockResolvedValue(ok(settings("OWNER")))
  vi.mocked(getTrashedProfiles).mockResolvedValue(ok<ProfileTrashResponse[]>([]))
})

describe("Team settings — help tips", () => {
  it("puts upload hints, field help and danger-zone explanations in tips", async () => {
    render(<TeamSettingsView />)
    const accent = await screen.findByLabelText("Client portal colour")

    const bannerHint = `${UPLOAD_IMAGE_TYPES_LABEL}, up to 10 MB. Cropped to 1500 × 500.`
    expect(screen.getByRole("heading", { name: "Banner" })).toBeVisible()
    expect(tip("Banner")).toHaveAccessibleDescription(bannerHint)
    expect(screen.getByText(bannerHint)).not.toBeVisible()

    const logoHint = `${UPLOAD_IMAGE_TYPES_LABEL}, up to 5 MB. Cropped to a square.`
    expect(tip("Logo")).toHaveAccessibleDescription(logoHint)
    expect(screen.getByText(logoHint)).not.toBeVisible()

    // The colour field keeps its help as its description; the line under it is gone.
    expect(tip("Client portal colour")).toHaveAccessibleDescription("Empty means the default colour.")
    expect(accent).toHaveAccessibleDescription("Empty means the default colour.")
    expect(screen.getByText("Empty means the default colour.")).not.toBeVisible()

    expect(tip("deleting this agency")).toHaveAccessibleDescription(
      "Moves it to trash for 30 days and suspends all of its folders. You can restore it until then."
    )
    expect(screen.getByText(/^Moves it to trash for 30 days and suspends/)).not.toBeVisible()

    await screen.findByText("No deleted agencies.")
    expect(tip("Deleted agencies")).toHaveAccessibleDescription(
      "Agencies you own stay here after deletion and can be restored for 30 days."
    )
    expect(screen.getByText(/^Agencies you own stay here/)).not.toBeVisible()
  })

  it("shows a colour typo as an error in view, added to the field's description", async () => {
    render(<TeamSettingsView />)
    const accent = await screen.findByLabelText("Client portal colour")

    fireEvent.change(accent, { target: { value: "#12" } })

    expect(screen.getByText("Use a hex colour like #4f46e5.")).toBeVisible()
    expect(accent).toHaveAccessibleDescription("Empty means the default colour. Use a hex colour like #4f46e5.")
    expect(accent).toHaveAttribute("aria-invalid", "true")
  })

  it("keeps the delete dialog's consequence text visible", async () => {
    render(<TeamSettingsView />)
    await screen.findByLabelText("Client portal colour")

    fireEvent.click(screen.getByRole("button", { name: "Delete" }))

    expect(
      await screen.findByText("Every folder in it is suspended. You can restore the agency within 30 days.")
    ).toBeVisible()
  })

  it("a member who isn't the owner still sees why nothing can be changed", async () => {
    vi.mocked(getProfileSettings).mockResolvedValue(ok(settings("USER")))
    render(<TeamSettingsView />)

    expect(await screen.findByText("Only the agency Owner can change these settings.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "About deleting this agency" })).not.toBeInTheDocument()
  })
})
