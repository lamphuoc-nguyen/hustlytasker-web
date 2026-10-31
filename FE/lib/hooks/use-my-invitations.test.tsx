import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError, acceptInvitation, declineInvitation, getMyPendingInvitations } from "@/lib/api"
import type { WorkspaceInvitationResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import { MyInvitationsProvider, useMyInvitations } from "./use-my-invitations"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, acceptInvitation: vi.fn(), declineInvitation: vi.fn(), getMyPendingInvitations: vi.fn() }
})
// One stable object, as the real hook gives: the provider reads again whenever `user` changes.
const session = vi.hoisted(() => ({ user: { id: "me" } }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => session }))

const wrapper = ({ children }: { children: ReactNode }) => <MyInvitationsProvider>{children}</MyInvitationsProvider>
const PENDING = { id: "inv-1", scope: "AGENCY", workspaceId: null, profileName: "Hustly Team" } as WorkspaceInvitationResponse

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getMyPendingInvitations).mockReset().mockResolvedValue(okResponse([PENDING]))
  vi.mocked(acceptInvitation).mockReset()
  vi.mocked(declineInvitation).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

async function loaded() {
  const { result } = renderHook(useMyInvitations, { wrapper })
  await waitFor(() => expect(result.current.invitations).toHaveLength(1))
  return result
}

describe("useMyInvitations — why answering failed, in English", () => {
  it.each([
    [1273, 403, "This agency has no seats left on its plan. Ask its Owner to add seats, then try again."],
    [1114, 400, "This invitation has expired. Ask for a new one."],
    [1227, 400, "This agency is in the trash."],
  ])("accepting: code %i", async (code, status, description) => {
    vi.mocked(acceptInvitation).mockRejectedValue(new ApiError(status, "Thông báo tiếng Việt", code))
    const result = await loaded()

    await act(async () => expect(await result.current.accept("inv-1")).toBeNull())

    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't accept invitation", description }))
    expect(result.current.invitations).toHaveLength(1)
  })

  it("never shows the server's Vietnamese for a code it doesn't know", async () => {
    vi.mocked(declineInvitation).mockRejectedValue(new ApiError(400, "Thông báo tiếng Việt", 9999))
    const result = await loaded()

    await act(async () => expect(await result.current.decline("inv-1")).toBe(false))

    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ description: "Please try again." }))
  })
})

describe("useMyInvitations — an answered invitation leaves the list", () => {
  it("whichever scope it was", async () => {
    vi.mocked(acceptInvitation).mockResolvedValue(
      okResponse({ scope: "AGENCY", workspaceId: null, workspaceName: null, profileId: "p-1", profileName: "Hustly Team" })
    )
    const result = await loaded()

    await act(async () => {
      expect((await result.current.accept("inv-1"))?.profileId).toBe("p-1")
    })

    expect(result.current.invitations).toEqual([])
  })
})
