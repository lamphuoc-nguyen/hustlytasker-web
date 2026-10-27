import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { ApiError } from "@/lib/api/client"
import { getProfileSettings, getTeamAvailability, getWorkspaceSettings, renameWorkspace } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import WorkspaceSettingsView, { renameErrorMessage } from "./workspace-settings-view"

/**
 * The help-tips pilot (QA-OUTPUT/help-tips/GUIDELINE.md): Folder settings prints titles, values and states; the sentence
 * that explained each section, row or field sits behind a (?) next to its title. These tests pin that split.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

const state = vi.hoisted(() => ({ members: [] as WorkspaceMemberRow[], profileRole: "OWNER" as "OWNER" | "MEMBER",
  workspaceRole: "OWNER" as "OWNER" | "ADMIN" | "MEMBER" }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: state.profileRole },
    profiles: [{ id: "p-1", name: "Northstar Studio", role: state.profileRole }],
    workspaces: [
      {
        id: "ws-1",
        name: "Main",
        description: null,
        profileId: "p-1",
        marketplaceOpen: true,
        status: "ACTIVE",
        createdAt: "2026-01-05T00:00:00Z",
        cycleMonth: null,
        cycleYear: null,
      },
    ],
    workspaceId: "ws-1",
    workspaceRole: state.workspaceRole,
    access: null,
    loading: false,
    error: null,
    reload: vi.fn(),
    refreshAccess: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "u-owner" } }) }))
vi.mock("@/lib/hooks/use-workspace-members", () => ({
  useWorkspaceMembers: () => ({ members: state.members, loading: false, error: null }),
}))
vi.mock("@/lib/hooks/use-entitlements", () => ({
  useEntitlements: () => ({ entitlements: null, loading: false, hasFeature: () => true }),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getWorkspaceSettings: vi.fn(),
    getTeamAvailability: vi.fn(),
    getProfileSettings: vi.fn(),
    renameWorkspace: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const SETTINGS: WorkspaceSettingsResponse = {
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
}

function member(userId: string, role: WorkspaceMemberRow["role"]): WorkspaceMemberRow {
  return { userId, role, username: userId, displayName: userId, avatarUrl: null }
}

/** The (?) for `topic`, and the full sentence it holds. */
function tip(topic: string) {
  return screen.getByRole("button", { name: `About ${topic}` })
}

beforeEach(() => {
  // Without this, a call recorded by one test is still on the mock in the next one — which is exactly what made the
  // "no request when the name is unchanged" case pass for the wrong reason while it was being written.
  vi.clearAllMocks()
  state.profileRole = "OWNER"
  state.workspaceRole = "OWNER"
  state.members = [member("u-owner", "OWNER"), member("u-owner-2", "OWNER"), member("u-ed", "MEMBER")]
  vi.mocked(getWorkspaceSettings).mockResolvedValue(ok(SETTINGS))
  vi.mocked(getTeamAvailability).mockResolvedValue(ok({ rules: [], exceptions: [], dailyRecords: [] }))
  // The portal appearance panel stays on its skeleton — these tests are about the rows around it.
  vi.mocked(getProfileSettings).mockReturnValue(new Promise(() => {}))
})

describe("Folder settings › General", () => {
  it("shows titles, values and states; every explanation is a (?) next to its title", async () => {
    render(<WorkspaceSettingsView />)
    await screen.findByRole("heading", { name: "Payroll" })

    // Page header: the folder's name stays, the scope sentence moved into the title's tip.
    expect(screen.getByText("Main", { selector: "p" })).toBeVisible()
    expect(screen.getByRole("heading", { name: "Folder settings" })).toBeVisible()
    expect(tip("Folder settings")).toHaveAccessibleDescription(
      "Settings apply to this folder. The portal's look, the notification defaults and access from other agencies apply to the whole agency. Personal preferences are labelled where they appear."
    )
    expect(screen.queryByText(/Settings apply to this folder/)).not.toBeVisible()

    // Folder card: values stay; where the marketplace is managed is now the Marketplace row's tip.
    // UX WP0.5: a state, not a referral to a team the customer can't reach.
    // QA S6 (BUG-S6-009): the folder card is no longer read-only — the name is editable for ADMIN+.
    expect(tip("Folder")).toHaveAccessibleDescription("Only the name can be changed here.")
    expect(screen.queryByText(/Ask engineering/)).not.toBeInTheDocument()
    expect(screen.getByText("Open")).toBeVisible()
    expect(tip("Marketplace")).toHaveAccessibleDescription("Managed on the folder's own page.")

    // Panels on the tab follow the same rule.
    expect(tip("Payroll")).toHaveAccessibleDescription("How pay is ranked in Reports & analytics.")
    expect(tip("Workload capacity")).toHaveAccessibleDescription(/^What a team's capacity would be built from\./)

    // Danger zone: what Leave and Delete do is in their tips; the confirmation dialogs still say it before acting.
    expect(tip("leaving this folder")).toHaveAccessibleDescription(
      "You'll lose access immediately. An Owner or Supervisor of the folder can invite you again later."
    )
    expect(tip("deleting this folder")).toHaveAccessibleDescription(/^Moves it to trash for 30 days\./)
    expect(screen.getByText(/^Moves it to trash for 30 days\./)).not.toBeVisible()
  })

  it("a sole owner still sees why Leave is disabled — that's state, not a description", async () => {
    state.members = [member("u-owner", "OWNER"), member("u-ed", "MEMBER")]
    render(<WorkspaceSettingsView />)
    await screen.findByRole("heading", { name: "Payroll" })

    expect(
      screen.getByText("You're the only Owner — make another member Owner or delete the folder instead.")
    ).toBeVisible()
    expect(screen.getByRole("button", { name: "Leave" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: "About leaving this folder" })).not.toBeInTheDocument()
  })
})

describe("Folder settings › Client portal", () => {
  it("lists each plan feature with its title and plan state; what it does is in its tip", async () => {
    render(<WorkspaceSettingsView initialTab="portal" />)
    await screen.findByRole("heading", { name: "Download policy" })

    expect(tip("Portal features")).toHaveAccessibleDescription(
      "What clients can see and do. Portal access itself is switched on per client, on the Brands page."
    )
    expect(screen.getByText("White label")).toBeVisible()
    expect(tip("White label")).toHaveAccessibleDescription(
      "Remove “Powered by HustlyTasker” from the portal and from review links."
    )
    expect(screen.getByText(/^Remove “Powered by HustlyTasker”/)).not.toBeVisible()

    // Download policy: each option keeps its explanation as the radio's description, behind the option's (?).
    const afterApproval = screen.getByRole("radio", { name: "After approval" })
    expect(afterApproval).toBeChecked()
    expect(afterApproval).toHaveAccessibleDescription(/^Clients may download a deliverable once they have approved it/)
    expect(tip("Download policy")).toHaveAccessibleDescription(/Downloads are the original file\./)
  })
})

describe("Folder settings › Trash tab link", () => {
  it("opens General, not an empty page, for someone who cannot see the Trash tab (BUG-S1-009)", async () => {
    state.profileRole = "MEMBER"
    render(<WorkspaceSettingsView initialTab="trash" />)
    await screen.findByRole("heading", { name: "Payroll" })

    expect(screen.queryByRole("tab", { name: "Trash" })).not.toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true")
  })

  it("keeps the Trash tab for the agency Owner", async () => {
    render(<WorkspaceSettingsView initialTab="trash" />)

    expect(await screen.findByRole("tab", { name: "Trash" })).toHaveAttribute("aria-selected", "true")
  })
})

/**
 * QA S6 (BUG-S6-009). The server has always been able to rename a folder — `WorkspaceServiceImpl.renameWorkspace`,
 * ADMIN+, with a partial unique index deciding duplicates — but the web side never called it and said so in a tooltip
 * ("Read-only for now."). These pin the wiring, the gate, and the two refusals worth telling apart.
 */
describe("Folder rename (BUG-S6-009)", () => {
  it("lets an Admin rename, and sends the trimmed name", async () => {
    vi.mocked(renameWorkspace).mockResolvedValue(ok(null) as never)
    render(<WorkspaceSettingsView initialTab="general" />)

    fireEvent.click(await screen.findByRole("button", { name: "Rename" }))
    fireEvent.change(screen.getByRole("textbox", { name: "Folder name" }), { target: { value: "  Second floor  " } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(renameWorkspace).toHaveBeenCalledWith("ws-1", "Second floor"))
  })

  it("spends no request when the name comes back unchanged", async () => {
    render(<WorkspaceSettingsView initialTab="general" />)

    fireEvent.click(await screen.findByRole("button", { name: "Rename" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Folder name" })).not.toBeInTheDocument())
    expect(renameWorkspace).not.toHaveBeenCalled()
  })

  it("does not offer it to someone below Admin, and says who can", async () => {
    state.workspaceRole = "MEMBER"
    render(<WorkspaceSettingsView initialTab="general" />)

    await screen.findByRole("heading", { name: "Folder settings" })
    expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument()
    expect(tip("Folder")).toHaveAccessibleDescription("Read-only — ask an Admin to rename this folder.")
  })
})

describe("renameErrorMessage", () => {
  const code = (c: number) => new ApiError(400, "Yêu cầu không hợp lệ", c)

  it("tells a taken name apart from a folder in the trash", () => {
    expect(renameErrorMessage(code(1107), "Main")).toMatch(/already called “Main”/)
    expect(renameErrorMessage(code(1109), "Main")).toMatch(/in the trash/)
    expect(renameErrorMessage(code(1107), "Main")).not.toBe(renameErrorMessage(code(1109), "Main"))
  })

  it("falls back to English — never the server's Vietnamese", () => {
    const message = renameErrorMessage(code(9999), "Main")
    expect(message).toBe("Couldn't rename the folder. Please try again.")
    expect(message).not.toMatch(/Yêu cầu/)
  })
})
