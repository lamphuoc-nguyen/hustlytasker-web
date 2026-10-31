import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ApiResponse, ClientResponse, ClientShareLinkResponse } from "@/lib/api"
import { getClientShareLinks, revokeClientShareLink, setClientAcceptsRequests } from "@/lib/api"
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

describe("ShareClientLinkDialog — revoking", () => {
  const LINKS = [
    { id: "link-new", createdAt: "2026-10-31T16:00:00Z", accessCount: 0 },
    { id: "link-old", createdAt: "2026-06-18T16:00:00Z", accessCount: 74 },
  ] as unknown as ClientShareLinkResponse[]

  async function renderTwoLinks() {
    vi.mocked(getClientShareLinks).mockResolvedValue(ok(LINKS))
    render(<ShareClientLinkDialog open onOpenChange={vi.fn()} client={CLIENT} workspaceId="ws-1" />)
    const rows = await screen.findAllByRole("listitem")
    return { fresh: within(rows[0]), old: within(rows[1]) }
  }

  function askBoth({ fresh, old }: Awaited<ReturnType<typeof renderTwoLinks>>) {
    fireEvent.click(fresh.getByRole("button", { name: "Revoke" }))
    fireEvent.click(old.getByRole("button", { name: "Revoke" }))
  }

  it("asking on one link leaves the other link's confirmation open", async () => {
    const rows = await renderTwoLinks()
    askBoth(rows)

    expect(rows.fresh.getByRole("button", { name: "Cancel" })).toBeInTheDocument()
    expect(rows.old.getByRole("button", { name: "Cancel" })).toBeInTheDocument()
  })

  it("Cancel closes only its own link", async () => {
    const rows = await renderTwoLinks()
    askBoth(rows)

    fireEvent.click(rows.fresh.getByRole("button", { name: "Cancel" }))

    expect(rows.fresh.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument()
    expect(rows.old.getByRole("button", { name: "Cancel" })).toBeInTheDocument()
  })

  it("revokes both links, and finishing one keeps the other's confirmation open", async () => {
    vi.mocked(revokeClientShareLink).mockReset().mockResolvedValue(ok(undefined) as never)
    const rows = await renderTwoLinks()
    askBoth(rows)

    fireEvent.click(rows.fresh.getByRole("button", { name: "Revoke" }))
    await waitFor(() => expect(rows.fresh.getByText("Revoked")).toBeInTheDocument())
    expect(rows.old.getByRole("button", { name: "Cancel" })).toBeInTheDocument()

    fireEvent.click(rows.old.getByRole("button", { name: "Revoke" }))
    await waitFor(() => expect(rows.old.getByText("Revoked")).toBeInTheDocument())
    expect(revokeClientShareLink).toHaveBeenCalledWith("ws-1", "link-new")
    expect(revokeClientShareLink).toHaveBeenCalledWith("ws-1", "link-old")
  })
})
