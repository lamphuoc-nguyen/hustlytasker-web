import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { inviteToAgency, inviteToWorkspace } from "@/lib/api"
import { ApiError } from "@/lib/api/client"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"

import InviteDialog, { inviteErrorMessage } from "./invite-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, inviteToAgency: vi.fn(), inviteToWorkspace: vi.fn() }
})

/**
 * QA S6 (BUG-S6-003) — why an invite was refused.
 *
 * <p>The server tells these apart already (`WorkspaceInvitationServiceImpl`): 1001 no such account, 1110 already in
 * this folder, 1115 a client of the agency, 429 the invite rate limit. All four reached the dialog as one sentence,
 * so a typo and a duplicate read identically — and because the identifier is normalised server-side
 * (`trim().toLowerCase()`), "TESTEDITOR2" and "  testeditor2  " resolve to the same person: what looked like a
 * case or whitespace bug was this message.
 */
describe("inviteErrorMessage", () => {
  const codes = (code: number) => new ApiError(400, "Yêu cầu không hợp lệ", code)

  it("names the reason the server gave", () => {
    expect(inviteErrorMessage(codes(1001), "gpt-qa-nobody")).toMatch(/No account matches “gpt-qa-nobody”/)
    expect(inviteErrorMessage(codes(1110), "testeditor")).toMatch(/testeditor is already in this folder/)
    expect(inviteErrorMessage(codes(1115), "a-client")).toMatch(/is a client of this agency/)
    expect(inviteErrorMessage(codes(429), "testforeign")).toMatch(/Too many invites in a short time/)
  })

  it("tells the four cases apart", () => {
    const said = [1001, 1110, 1115, 429].map((c) => inviteErrorMessage(codes(c), "someone"))
    expect(new Set(said).size).toBe(4)
  })

  it("falls back to English — never the server's Vietnamese — for anything else", () => {
    const message = inviteErrorMessage(codes(9999), "someone")
    expect(message).toBe("Couldn't send the invite. Please try again.")
    expect(message).not.toMatch(/Yêu cầu/)
  })

  it("speaks of the agency when the invite was into the agency", () => {
    expect(inviteErrorMessage(codes(1637), "minh", "AGENCY")).toBe("minh is already in this agency.")
    expect(inviteErrorMessage(codes(1115), "a-client", "AGENCY")).toBe(
      "a-client is a client of this agency, so they can't join it as a team member."
    )
    expect(inviteErrorMessage(codes(1115), "a-client", "FOLDER")).toMatch(/can't join a folder/)
  })
})

describe("InviteDialog — into the agency, or into this folder", () => {
  const AGENCY = { id: "p-1", name: "Velox Studio" }
  let toastAdd: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.mocked(inviteToAgency).mockReset().mockResolvedValue(okResponse({ invitationId: "inv-1", reinvite: false }))
    vi.mocked(inviteToWorkspace)
      .mockReset()
      .mockResolvedValue(okResponse({ directAdd: false, reinvite: false, memberId: null, invitationId: "inv-2" }))
    toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
  })

  afterEach(() => {
    toastAdd.mockRestore()
  })

  async function openDialog(trigger: string) {
    fireEvent.click(screen.getByRole("button", { name: trigger }))
    return within(await screen.findByRole("dialog"))
  }

  function fillIn(dialog: ReturnType<typeof within>, who: string) {
    fireEvent.change(dialog.getByLabelText("Username or email"), { target: { value: who } })
    fireEvent.click(dialog.getByRole("button", { name: "Send invite" }))
  }

  it("defaults to the agency when the viewer may invite there: no role to pick, and the hint says what they will see", async () => {
    const onInvited = vi.fn()
    render(<InviteDialog workspaceId="ws-1" agency={AGENCY} onInvited={onInvited} />)
    const dialog = await openDialog("Invite people")

    expect(dialog.getByRole("heading", { name: "Invite people" })).toBeInTheDocument()
    expect(dialog.getByRole("radiogroup", { name: "Invite to" })).toBeInTheDocument()
    expect(dialog.getByRole("radio", { name: "Agency" })).toBeChecked()
    expect(dialog.queryByText("Role")).not.toBeInTheDocument()
    expect(
      dialog.getByText(
        /They join Velox Studio and see only the tasks assigned to them\. A folder appears for them when you assign them a task there\./
      )
    ).toBeInTheDocument()

    fillIn(dialog, " minh ")
    await waitFor(() => expect(inviteToAgency).toHaveBeenCalledWith("p-1", { usernameOrEmail: "minh", message: undefined }))
    expect(inviteToWorkspace).not.toHaveBeenCalled()
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Invite sent to minh", description: "They'll appear under Invitations until they accept." })
    )
    expect(onInvited).toHaveBeenCalledOnce()
  })

  it("says so when a pending invite was refreshed", async () => {
    vi.mocked(inviteToAgency).mockResolvedValue(okResponse({ invitationId: "inv-1", reinvite: true }))
    render(<InviteDialog workspaceId="ws-1" agency={AGENCY} />)
    fillIn(await openDialog("Invite people"), "minh")
    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: "Invite sent again to minh" })))
  })

  it("keeps the folder invite as it was behind This folder", async () => {
    render(<InviteDialog workspaceId="ws-1" agency={AGENCY} />)
    const dialog = await openDialog("Invite people")

    fireEvent.click(dialog.getByRole("radio", { name: "This folder" }))
    expect(dialog.getByText("Role")).toBeInTheDocument()
    expect(dialog.getByText(/they.re added immediately, otherwise they.ll get a pending invite\./)).toBeInTheDocument()

    fillIn(dialog, "minh")
    await waitFor(() =>
      expect(inviteToWorkspace).toHaveBeenCalledWith("ws-1", { usernameOrEmail: "minh", role: "MEMBER", message: undefined })
    )
    expect(inviteToAgency).not.toHaveBeenCalled()
  })

  it("offers no choice to a viewer who may only invite to the folder", async () => {
    render(<InviteDialog workspaceId="ws-1" agency={null} />)
    const dialog = await openDialog("Invite people")

    expect(dialog.getByRole("heading", { name: "Invite to folder" })).toBeInTheDocument()
    expect(dialog.queryByRole("radiogroup")).not.toBeInTheDocument()
    expect(dialog.getByText("Role")).toBeInTheDocument()

    fillIn(dialog, "minh")
    await waitFor(() => expect(inviteToWorkspace).toHaveBeenCalled())
  })

  it("invites only into the agency where there is no folder to choose", async () => {
    render(<InviteDialog agency={AGENCY} />)
    const dialog = await openDialog("Invite to agency")

    expect(dialog.getByRole("heading", { name: "Invite to agency" })).toBeInTheDocument()
    expect(dialog.queryByRole("radiogroup")).not.toBeInTheDocument()
    expect(dialog.queryByText("Role")).not.toBeInTheDocument()

    fillIn(dialog, "minh")
    await waitFor(() => expect(inviteToAgency).toHaveBeenCalled())
  })

  it("stays open with the reason when the person is in the agency already", async () => {
    vi.mocked(inviteToAgency).mockRejectedValue(new ApiError(400, "Người dùng đã thuộc Agency này", 1637))
    render(<InviteDialog workspaceId="ws-1" agency={AGENCY} />)
    const dialog = await openDialog("Invite people")

    fillIn(dialog, "minh")
    expect(await dialog.findByText("minh is already in this agency.")).toBeInTheDocument()
    expect(toastAdd).not.toHaveBeenCalled()
  })
})
