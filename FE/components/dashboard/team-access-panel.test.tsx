import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  ApiError,
  getMemberUnpaidPay,
  getPendingCrossTeamRequests,
  getProfileMembers,
  getProfileWorkspaces,
  removeCrossTeamAccess,
} from "@/lib/api"
import type { MemberUnpaidPayResponse, ProfileMemberResponse, ProfileResponse, WorkspaceResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import TeamAccessPanel from "./team-access-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getPendingCrossTeamRequests: vi.fn(),
    getProfileMembers: vi.fn(),
    getProfileWorkspaces: vi.fn(),
    getMemberUnpaidPay: vi.fn(),
    removeCrossTeamAccess: vi.fn(),
  }
})

const PROFILE = { id: "p-1", name: "Velox Studio", role: "OWNER" } as ProfileResponse
const MIA: ProfileMemberResponse = {
  userId: "u-mia",
  role: "USER",
  grantedAt: "2026-09-01T00:00:00",
  username: "mia",
  displayName: "Mia",
  avatarUrl: null,
}
const WORKSPACES = [
  { id: "ws-a", name: "Production" },
  { id: "ws-b", name: "Archive" },
] as WorkspaceResponse[]

const OWED: MemberUnpaidPayResponse = {
  userId: "u-mia",
  hasUnpaidPay: true,
  taskCount: 2,
  amountVnd: 800000,
  periods: [{ periodId: "pp-oct", periodName: "October 2026", status: "OPEN", taskCount: 2, amountVnd: 800000 }],
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getPendingCrossTeamRequests).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([MIA]))
  vi.mocked(getProfileWorkspaces).mockReset().mockResolvedValue(okResponse(WORKSPACES))
  vi.mocked(getMemberUnpaidPay).mockReset()
  vi.mocked(removeCrossTeamAccess).mockReset().mockResolvedValue(okResponse(null))
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderPanel() {
  render(<TeamAccessPanel profile={PROFILE} canManage canRequest={false} currentUserId="u-owner" />)
}

describe("TeamAccessPanel — removing someone checks their unpaid pay in every workspace (round C)", () => {
  it("warns per workspace before the confirm, and still removes", async () => {
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId) =>
      okResponse(workspaceId === "ws-a" ? OWED : { ...OWED, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    )
    renderPanel()

    fireEvent.click(await screen.findByRole("button", { name: "Remove" }))
    expect(
      await screen.findByText(
        "Mia has 2 completed tasks not paid yet (800.000 ₫) in Production. They will still be paid from the period — remove anyway?"
      )
    ).toBeInTheDocument()
    expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-mia")
    expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-b", "u-mia")

    fireEvent.click(screen.getByRole("button", { name: "Remove anyway" }))
    await waitFor(() => expect(removeCrossTeamAccess).toHaveBeenCalledWith("p-1", "u-mia"))
  })

  it("keeps the latest person's check when an earlier one answers later", async () => {
    const leo: ProfileMemberResponse = { ...MIA, userId: "u-leo", username: "leo", displayName: "Leo" }
    vi.mocked(getProfileMembers).mockResolvedValue(okResponse([MIA, leo]))
    let answerMia: () => void = () => {}
    const miaAnswered = new Promise<void>((resolve) => (answerMia = resolve))
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId, userId) => {
      if (userId === "u-mia") {
        await miaAnswered
        return okResponse(OWED)
      }
      return okResponse({ ...OWED, userId, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    })
    renderPanel()

    const rowOf = (name: string) => screen.getByText(name, { selector: "p" }).closest(".px-5") as HTMLElement
    await screen.findByText("Leo", { selector: "p" })
    const removeMia = within(rowOf("Mia")).getByRole("button", { name: "Remove" })
    const removeLeo = within(rowOf("Leo")).getByRole("button", { name: "Remove" })
    fireEvent.click(removeMia)
    await waitFor(() => expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-mia"))
    fireEvent.click(removeLeo)
    await waitFor(() => expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-leo"))
    await waitFor(() => expect(screen.queryByText("Checking unpaid pay...")).not.toBeInTheDocument())

    answerMia()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText("Checking unpaid pay...")).not.toBeInTheDocument()
    expect(screen.queryByText(/not paid yet/)).not.toBeInTheDocument()
    // Leo's confirm stays usable.
    expect(within(rowOf("Leo")).getByRole("button", { name: "Remove" })).toBeEnabled()
  })

  it("asks plainly when nothing is owed anywhere (not a member of a workspace counts as nothing there)", async () => {
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId) => {
      if (workspaceId === "ws-b") throw new ApiError(400, "x", 1117)
      return okResponse({ ...OWED, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    })
    renderPanel()

    fireEvent.click(await screen.findByRole("button", { name: "Remove" }))
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled())
    expect(screen.queryByText(/not paid yet/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Couldn't check/)).not.toBeInTheDocument()
  })
})
