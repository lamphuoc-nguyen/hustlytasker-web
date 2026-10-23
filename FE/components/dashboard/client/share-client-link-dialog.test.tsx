import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ApiResponse, ClientResponse, ClientShareLinkResponse } from "@/lib/api"
import { getClientShareLinks, setClientAcceptsRequests } from "@/lib/api"
import { ShareClientLinkDialog } from "./share-client-link-dialog"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the "Receive requests" row prints its title and switch; what it does
 * sits behind a (?) after the title and stays the switch's accessible description. The dialog's own warning about
 * active links stays printed.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getClientShareLinks: vi.fn(),
    createClientShareLink: vi.fn(),
    revokeClientShareLink: vi.fn(),
    setClientAcceptsRequests: vi.fn(),
    setClientShareLinkPassphrase: vi.fn(),
    setClientRequireLinkPassword: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const CLIENT = {
  id: 7,
  name: "Northwind",
  acceptsRequests: false,
  requireLinkPassword: false,
  subsidiaries: null,
} as unknown as ClientResponse

const REQUESTS_HELP = "Let Northwind send new task requests from their portal."

beforeEach(() => {
  vi.mocked(getClientShareLinks).mockReset().mockResolvedValue(ok<ClientShareLinkResponse[]>([]))
  vi.mocked(setClientAcceptsRequests)
    .mockReset()
    .mockResolvedValue(ok({ ...CLIENT, acceptsRequests: true }))
})

describe("ShareClientLinkDialog — help tips", () => {
  it("Receive requests: the explanation is in the tip and the switch's description; the row still toggles", async () => {
    render(<ShareClientLinkDialog open onOpenChange={vi.fn()} client={CLIENT} workspaceId="ws-1" />)
    await screen.findByText("No links yet.")

    expect(screen.getByRole("button", { name: "About Receive requests" })).toHaveAccessibleDescription(REQUESTS_HELP)
    const toggle = screen.getByRole("switch", { name: "Receive requests" })
    expect(toggle).toHaveAccessibleDescription(REQUESTS_HELP)
    expect(screen.getByText(REQUESTS_HELP)).not.toBeVisible()

    // The (?) doesn't flip the switch it sits beside; the label does.
    fireEvent.click(screen.getByRole("button", { name: "About Receive requests" }))
    expect(setClientAcceptsRequests).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText("Receive requests", { selector: "label" }))
    expect(setClientAcceptsRequests).toHaveBeenCalledWith("ws-1", 7, { acceptsRequests: true })
  })

  it("keeps the dialog's warning about active links printed", async () => {
    render(<ShareClientLinkDialog open onOpenChange={vi.fn()} client={CLIENT} workspaceId="ws-1" />)
    expect(
      await screen.findByText(
        "Anyone with an active link can open Northwind's portal. Revoking a link cuts off access immediately.",
        { normalizer: (text) => text.replace(/\s+/g, " ").trim() }
      )
    ).not.toHaveClass("sr-only")
  })
})
