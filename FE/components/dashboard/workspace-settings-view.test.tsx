import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { getProfileSettings, getTeamAvailability, getWorkspaceSettings } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import WorkspaceSettingsView from "./workspace-settings-view"

/**
 * The help-tips pilot (QA-OUTPUT/help-tips/GUIDELINE.md): Folder settings prints titles, values and states; the sentence
 * that explained each section, row or field sits behind a (?) next to its title. These tests pin that split.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

const state = vi.hoisted(() => ({ members: [] as WorkspaceMemberRow[], profileRole: "OWNER" as "OWNER" | "MEMBER" }))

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
    workspaceRole: "OWNER",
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
  state.profileRole = "OWNER"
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
    expect(tip("Folder")).toHaveAccessibleDescription("Read-only for now.")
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
