import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { ApiError } from "@/lib/api"
import InviteDialog from "@/components/dashboard/invite-dialog"
import { inviteErrorMessage, isEmailAddress } from "@/lib/format-invitation"

const inviteToWorkspace = vi.fn()

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  inviteToWorkspace: (...args: unknown[]) => inviteToWorkspace(...args),
}))

beforeEach(() => inviteToWorkspace.mockReset())

function openAndType(value: string) {
  render(<InviteDialog workspaceId="ws-1" />)
  fireEvent.click(screen.getByRole("button", { name: /Invite people/ }))
  fireEvent.change(screen.getByLabelText("Email"), { target: { value } })
  fireEvent.click(screen.getByRole("button", { name: /Send invite/ }))
}

describe("InviteDialog (U15)", () => {
  it("checks the email's format before asking the server", async () => {
    openAndType("jane.doe")
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid email address")
    expect(inviteToWorkspace).not.toHaveBeenCalled()
  })

  it("sends a well-formed email", async () => {
    inviteToWorkspace.mockResolvedValue({ data: {} })
    openAndType("  jane@acme.com ")
    await vi.waitFor(() =>
      expect(inviteToWorkspace).toHaveBeenCalledWith("ws-1", expect.objectContaining({ usernameOrEmail: "jane@acme.com" }))
    )
  })
})

describe("inviteErrorMessage", () => {
  // The server answers an unknown email with 1001 and creates nothing; the dialog shows this line, not its Vietnamese.
  it("says plainly when no account uses the email", () => {
    expect(inviteErrorMessage(new ApiError(404, "Tài khoản không tồn tại", 1001))).toBe(
      "User does not exist — no account uses this email. They need to sign up first."
    )
  })

  it("names the other refusals too", () => {
    expect(inviteErrorMessage(new ApiError(400, "…", 1110))).toBe("They're already a member of this workspace.")
    expect(inviteErrorMessage(new ApiError(429, "…", 429))).toBe("Too many invites in a short time. Try again later.")
  })

  it("falls back to the server's message for anything else, and a generic line for non-API failures", () => {
    expect(inviteErrorMessage(new ApiError(500, "Server said no", 9999))).toBe("Server said no")
    expect(inviteErrorMessage(new TypeError("fetch failed"))).toBe("Couldn't send the invite. Please try again.")
  })
})

describe("isEmailAddress", () => {
  it.each([
    ["jane@acme.com", true],
    [" jane@acme.co.uk ", true],
    ["jane", false],
    ["jane@acme", false],
    ["jane @acme.com", false],
    ["@acme.com", false],
  ])("%s → %s", (value, expected) => {
    expect(isEmailAddress(value)).toBe(expected)
  })
})
