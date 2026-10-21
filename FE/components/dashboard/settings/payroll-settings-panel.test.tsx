import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { ApiError, getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import PayrollSettingsPanel, { MONTHLY_RANK_ADJUSTMENTS_TITLE } from "./payroll-settings-panel"

// Only the two settings calls are replaced; everything else in the API module stays real.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getWorkspaceSettings: vi.fn(), updateWorkspaceSettings: vi.fn() }
})

const TITLE = MONTHLY_RANK_ADJUSTMENTS_TITLE
const DESCRIPTION =
  "Off: editors are ranked by the pay of their completed tasks, the order bonus tiers use. On: each editor's adjustments in the period are added before ranking. Bonuses already given never change."

/** A workspace on the defaults: every switch off — the Monthly rank does not count adjustments (V87). */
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

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

/** The switch's own (hidden) checkbox — its label points at it, and it carries the checked and disabled state. */
function switchInput(): HTMLInputElement {
  const label = screen.getByText(TITLE, { selector: "label" }) as HTMLLabelElement
  const input = document.getElementById(label.htmlFor)
  if (!(input instanceof HTMLInputElement)) throw new Error("no switch")
  return input
}

/** Press the switch the way a person does: on the visible control, which toggles its checkbox. */
function press() {
  const control = switchInput().previousElementSibling
  if (!(control instanceof HTMLElement) || control.getAttribute("role") !== "switch") throw new Error("no switch control")
  fireEvent.click(control)
}

async function renderPanel(saved: WorkspaceSettingsResponse, canEdit: boolean) {
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(saved))
  render(<PayrollSettingsPanel workspaceId="ws-1" canEdit={canEdit} />)
  await screen.findByText(TITLE, { selector: "label" })
}

beforeEach(() => {
  vi.mocked(getWorkspaceSettings).mockReset()
  vi.mocked(updateWorkspaceSettings).mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("General › Payroll — Count adjustments in the Monthly rank", () => {
  it("is off by default, says what each state does, and an admin's Save sends only this switch", async () => {
    const addToast = vi.spyOn(toast, "add")
    await renderPanel(settings(), true)

    expect(screen.getByRole("heading", { name: "Payroll" })).toBeInTheDocument()
    // What the switch does waits behind the (?) next to its title: not printed on the page, still read with the switch.
    expect(screen.getByRole("button", { name: "About Payroll" })).toHaveAccessibleDescription(
      "How pay is ranked in Reports & analytics."
    )
    expect(screen.getByRole("button", { name: `About ${TITLE}` })).toHaveAccessibleDescription(DESCRIPTION)
    expect(screen.getByRole("switch")).toHaveAccessibleDescription(DESCRIPTION)
    expect(screen.getByText(DESCRIPTION)).not.toBeVisible()
    expect(switchInput()).not.toBeChecked()
    expect(switchInput()).toBeEnabled()
    expect(screen.queryByText(/Only the folder's Owners and Supervisors can change this/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()

    press()
    expect(switchInput()).toBeChecked()
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes")
    vi.mocked(updateWorkspaceSettings).mockResolvedValue(ok(settings({ monthlyRankCountsAdjustments: true })))
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))

    await waitFor(() => expect(addToast).toHaveBeenCalledWith({ type: "success", title: "Payroll settings saved" }))
    expect(updateWorkspaceSettings).toHaveBeenCalledTimes(1)
    expect(updateWorkspaceSettings).toHaveBeenCalledWith("ws-1", { monthlyRankCountsAdjustments: true })
    expect(switchInput()).toBeChecked()
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
  })

  it("an admin turns a saved ON back off, and Cancel puts an unsaved change back", async () => {
    await renderPanel(settings({ monthlyRankCountsAdjustments: true }), true)
    expect(switchInput()).toBeChecked()

    press()
    expect(switchInput()).not.toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(switchInput()).toBeChecked()
    expect(updateWorkspaceSettings).not.toHaveBeenCalled()

    press()
    vi.mocked(updateWorkspaceSettings).mockResolvedValue(ok(settings({ monthlyRankCountsAdjustments: false })))
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
    await waitFor(() =>
      expect(updateWorkspaceSettings).toHaveBeenCalledWith("ws-1", { monthlyRankCountsAdjustments: false })
    )
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled())
    expect(switchInput()).not.toBeChecked()
  })

  it("a failed save says so in English, keeps the unsaved change, and can be tried again", async () => {
    const addToast = vi.spyOn(toast, "add")
    await renderPanel(settings(), true)
    vi.mocked(updateWorkspaceSettings).mockRejectedValueOnce(new ApiError(403, "QA-backend-text", 1270))

    press()
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))

    await waitFor(() =>
      expect(addToast).toHaveBeenCalledWith({
        type: "error",
        title: "Couldn't save the payroll settings",
        description: "Your agency's plan is in its grace period, so changes are paused. Renew the plan to make changes again.",
      })
    )
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
    expect(switchInput()).toBeChecked()
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes")
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled())

    // An error without a known code: the generic English text.
    vi.mocked(updateWorkspaceSettings).mockRejectedValueOnce(new Error("network down"))
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
    await waitFor(() =>
      expect(addToast).toHaveBeenLastCalledWith({
        type: "error",
        title: "Couldn't save the payroll settings",
        description: "Nothing was changed. Try again.",
      })
    )
  })

  it("someone who is not a workspace admin sees the saved value, read-only, with a hint and no Save", async () => {
    await renderPanel(settings({ monthlyRankCountsAdjustments: true }), false)

    expect(screen.getByText(/Only the folder's Owners and Supervisors can change this\./)).toBeInTheDocument()
    expect(switchInput()).toBeChecked()
    expect(switchInput()).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument()

    press()
    expect(switchInput()).toBeChecked()
    expect(updateWorkspaceSettings).not.toHaveBeenCalled()
  })

  it("a settings read that fails shows an English error instead of the switch", async () => {
    vi.mocked(getWorkspaceSettings).mockRejectedValue(new ApiError(403, "QA-backend-text", 1103))
    render(<PayrollSettingsPanel workspaceId="ws-1" canEdit />)

    expect(await screen.findByText("You don't have access to this folder.")).toBeInTheDocument()
    expect(screen.queryByText(TITLE, { selector: "label" })).not.toBeInTheDocument()
  })
})
