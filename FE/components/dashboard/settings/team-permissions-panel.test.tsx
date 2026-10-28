import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import TeamPermissionsPanel, { REQUIRE_START_HELP } from "./team-permissions-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getWorkspaceSettings: vi.fn(), updateWorkspaceSettings: vi.fn() }
})
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

const TITLE = "Require Start before editors see a task"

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
    requireStartToView: false,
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

const ok = <T,>(data: T): ApiResponse<T> => ({ code: 200, message: "OK", data })

/** The switch's own checkbox — its label points at it. */
function switchInput(): HTMLInputElement {
  const label = screen.getByText(TITLE, { selector: "label" }) as HTMLLabelElement
  const input = document.getElementById(label.htmlFor)
  if (!(input instanceof HTMLInputElement)) throw new Error("no switch")
  return input
}

beforeEach(() => {
  vi.mocked(getWorkspaceSettings).mockReset()
  vi.mocked(updateWorkspaceSettings).mockReset()
  vi.mocked(toast.add).mockReset()
})

describe("TeamPermissionsPanel — Require Start before editors see a task", () => {
  it("sits next to Lock task status for editors, off by default, with what it does behind its (?)", async () => {
    vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(settings()))
    render(<TeamPermissionsPanel workspaceId="ws-1" canEdit />)
    await screen.findByText(TITLE, { selector: "label" })

    const labels = Array.from(document.querySelectorAll("label")).map((label) => label.textContent)
    expect(labels.indexOf(TITLE)).toBe(labels.indexOf("Lock task status for editors") + 1)
    expect(switchInput()).not.toBeChecked()
    expect(screen.getByRole("button", { name: `About ${TITLE}` })).toHaveAccessibleDescription(REQUIRE_START_HELP)
  })

  it("saves only requireStartToView, the way T4 saves", async () => {
    vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(settings()))
    vi.mocked(updateWorkspaceSettings).mockResolvedValue(ok(settings({ requireStartToView: true })))
    render(<TeamPermissionsPanel workspaceId="ws-1" canEdit />)
    await screen.findByText(TITLE, { selector: "label" })

    fireEvent.click(switchInput())
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }))

    await waitFor(() => expect(updateWorkspaceSettings).toHaveBeenCalledWith("ws-1", { requireStartToView: true }))
    await waitFor(() => expect(switchInput()).toBeChecked())
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Team permissions saved" }))
  })

  it("reads a server without the switch (before V102) as off, and a reader can't change it", async () => {
    const older = settings()
    delete (older as Partial<WorkspaceSettingsResponse>).requireStartToView
    vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(older))
    render(<TeamPermissionsPanel workspaceId="ws-1" canEdit={false} />)
    await screen.findByText(TITLE, { selector: "label" })

    expect(switchInput()).not.toBeChecked()
    expect(switchInput()).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument()
  })
})
