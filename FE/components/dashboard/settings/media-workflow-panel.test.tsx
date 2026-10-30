import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ApiResponse, UpdateWorkspaceSettingsRequest, WorkspaceSettingsResponse } from "@/lib/api"
import { getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import MediaWorkflowPanel from "./media-workflow-panel"

// Only the two settings calls are replaced; everything else in the API module (status lists, types) stays real.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getWorkspaceSettings: vi.fn(), updateWorkspaceSettings: vi.fn() }
})

const C1 = "Move to review when a cut is ready"
const C2 = "Move task when the client requests changes"
const C3 = "Mark overdue and remind before deadline"
const T1 = "Advance parent after all outputs approved"
const T2 = "Reopen after new feedback"
const T3 = "Submit revised versions automatically"
const T5 = "Remind when a task sits still"
const SWITCHES = [C1, C2, C3, T1, T2, T3, T5]

/** A workspace on the defaults (owner decision 2026-10-04): every switch off, T5's kinds of wait 1 / 1 / 3 days. */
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
function switchInput(title: string): HTMLInputElement {
  const label = screen.getByText(title, { selector: "label" }) as HTMLLabelElement
  const input = document.getElementById(label.htmlFor)
  if (!(input instanceof HTMLInputElement)) throw new Error(`no switch for "${title}"`)
  return input
}

/** Press the switch the way a person does: on the visible control, which toggles its checkbox. */
function press(title: string) {
  const control = switchInput(title).previousElementSibling
  if (!(control instanceof HTMLElement) || control.getAttribute("role") !== "switch") {
    throw new Error(`no switch control for "${title}"`)
  }
  fireEvent.click(control)
}

async function renderPanel(saved: WorkspaceSettingsResponse, canEdit: boolean) {
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(saved))
  render(<MediaWorkflowPanel workspaceId="ws-1" canEdit={canEdit} />)
  await screen.findByText(C1, { selector: "label" })
}

beforeEach(() => {
  vi.mocked(getWorkspaceSettings).mockReset()
  vi.mocked(updateWorkspaceSettings).mockReset()
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("Media & workflow — AC49: someone who is not an admin", () => {
  it("sees every switch and its saved value but can change nothing, and has no Save or Cancel", async () => {
    await renderPanel(settings({ moveToReviewWhenReady: true, remindWhenIdle: true }), false)

    expect(screen.getByText(/Only the folder's Owners and Supervisors can change these\./)).toBeInTheDocument()
    for (const title of SWITCHES) {
      expect(switchInput(title)).toBeDisabled()
    }
    expect(switchInput(C1)).toBeChecked()
    expect(switchInput(T5)).toBeChecked()
    for (const days of screen.getAllByRole("spinbutton")) {
      expect(days).toBeDisabled()
    }
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument()

    press(C1)
    expect(switchInput(C1)).toBeChecked()
    expect(updateWorkspaceSettings).not.toHaveBeenCalled()
  })
})

describe("Media & workflow — AC47 / AC48: an admin edits a draft", () => {
  it("AC48: Cancel puts every edited switch back and saves nothing", async () => {
    await renderPanel(settings(), true)
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()

    press(C1)
    press(T1)
    press(T5)
    expect(switchInput(C1)).toBeChecked()
    expect(switchInput(T1)).toBeChecked()
    expect(switchInput(T5)).toBeChecked()
    expect(screen.getByRole("status")).toHaveTextContent("Unsaved changes")
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))

    for (const title of [C1, T1, T5]) {
      expect(switchInput(title)).not.toBeChecked()
    }
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
    expect(updateWorkspaceSettings).not.toHaveBeenCalled()
  })

  it("AC47: three switches go out in ONE save carrying only those three, and the screen then shows the saved values", async () => {
    const saved = settings()
    await renderPanel(saved, true)
    const afterSave = settings({ moveToReviewWhenReady: true, advanceParentOnOutputsApproved: true, remindWhenIdle: true })
    vi.mocked(updateWorkspaceSettings).mockResolvedValue(ok(afterSave))

    press(C1)
    press(T1)
    press(T5)
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))

    await waitFor(() => expect(updateWorkspaceSettings).toHaveBeenCalledTimes(1))
    const expected: UpdateWorkspaceSettingsRequest = {
      moveToReviewWhenReady: true,
      advanceParentOnOutputsApproved: true,
      remindWhenIdle: true,
    }
    expect(updateWorkspaceSettings).toHaveBeenCalledWith("ws-1", expected)
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument())
    expect(switchInput(C1)).toBeChecked()
    expect(switchInput(T1)).toBeChecked()
    expect(switchInput(T5)).toBeChecked()
    expect(switchInput(C3)).not.toBeChecked()
  })
})

describe("Media & workflow — AC34: T2 needs C2", () => {
  it("greys T2 out with the reason while C2 is off, and frees it once C2 is switched on", async () => {
    await renderPanel(
      settings({ reopenAfterClientFeedback: true, moveOnClientChanges: false, reopenAfterClientFeedbackEffective: false }),
      true,
    )

    expect(switchInput(T2)).toBeDisabled()
    expect(switchInput(T2)).toBeChecked()
    expect(
      screen.getByText(`Needs "${C2}" to be on. It stays on and starts working once that switch is on.`),
    ).toBeInTheDocument()

    press(C2)

    expect(switchInput(T2)).toBeEnabled()
    expect(screen.queryByText(/^Needs "/)).not.toBeInTheDocument()
  })

  it("greys T2 out on the defaults too (C2 off), without claiming it is on", async () => {
    await renderPanel(settings(), true)

    expect(switchInput(T2)).toBeDisabled()
    expect(switchInput(T2)).not.toBeChecked()
    expect(screen.getByText(`Needs "${C2}" to be on.`)).toBeInTheDocument()
  })
})

describe("Media & workflow — explanations wait behind a (?)", () => {
  it("prints titles and states only; every explanation is a help tip that is also read with its switch", async () => {
    await renderPanel(settings(), true)

    // The section's intro and the "always on" rule used to be a banner; now they sit in the headings' tips.
    const intro = screen.getByRole("button", { name: "About Media & workflow" })
    expect(intro).toHaveAccessibleDescription(/Review steps that run by themselves\..*Changes apply from when you save/)
    expect(screen.getByText(/Each switch starts off/)).not.toBeVisible()
    expect(screen.getByRole("button", { name: "About Core moves" })).toHaveAccessibleDescription(
      /^What the folder does by itself as work comes in\. Always on, no switch: a new cut/
    )
    expect(screen.getByRole("button", { name: "About Optional automations" })).toHaveAccessibleDescription(
      "Extra steps for agencies that want less clicking."
    )

    // One tip per switch, after its title, holding the full wording.
    for (const title of SWITCHES) {
      expect(screen.getByRole("button", { name: `About ${title}` })).toBeInTheDocument()
    }
    expect(screen.getByRole("button", { name: `About ${C1}` })).toHaveAccessibleDescription(
      /^When a new cut finishes processing, the task moves to/
    )

    // T5's kinds of wait: the title is shown, what it reminds about is in the tip and on the switch.
    const waits = screen.getByRole("list", { name: "Kinds of wait" })
    const waitTips = within(waits).getAllByRole("button", { name: /^About / })
    expect(waitTips).toHaveLength(3)
    for (const tip of waitTips) expect(tip).toHaveAccessibleDescription(/^Reminds the /)
    for (const sw of within(waits).getAllByRole("switch")) expect(sw).toHaveAccessibleDescription(/^Reminds the /)

    // State stays in view: why T2 can't be used yet.
    expect(screen.getByText(`Needs "${C2}" to be on.`)).toBeVisible()
  })
})

describe("Media & workflow — the editor rules kept in Team permissions", () => {
  it("mirrors T4 and the start gate read-only, each with its own way to Team permissions", async () => {
    const open = vi.fn()
    vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(settings({ requireStartToView: true } as Partial<WorkspaceSettingsResponse>)))
    render(<MediaWorkflowPanel workspaceId="ws-1" canEdit onOpenTeamPermissions={open} />)
    await screen.findByText(C1, { selector: "label" })

    const t4 = screen.getByRole("button", { name: "Open Team permissions: Lock task status for editors" })
    const gate = screen.getByRole("button", { name: "Open Team permissions: Require Start before editors see a task" })
    expect(t4.closest('[data-slot="card"]')).toHaveTextContent("Off")
    expect(gate.closest('[data-slot="card"]')).toHaveTextContent("On")
    fireEvent.click(gate)
    expect(open).toHaveBeenCalledOnce()
  })
})
