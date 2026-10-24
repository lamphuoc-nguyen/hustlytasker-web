import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ApiResponse, ClientResponse } from "@/lib/api"
import { deleteClient, getClients } from "@/lib/api"
import ClientsView from "./clients-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the Brands page prints its title, count and selection; the page
 * subtitle and what Delete does to the selection sit behind a (?) next to them.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" },
    workspaceId: "ws-1",
    access: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

const treeReload = vi.hoisted(() => vi.fn())
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => ({ reload: treeReload }),
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getClients: vi.fn(), deleteClient: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const NORTHWIND = {
  id: 7,
  name: "Northwind",
  parentId: null,
  status: "ACTIVE",
  tier: "A",
  inputQuality: 4,
  paymentRating: 4,
  depositBalance: 0,
  acceptsRequests: false,
  brandFolderId: null,
  brandKind: "CLIENT",
  subsidiaries: [],
} as unknown as ClientResponse

const DELETE_HELP = "Move the selected clients to trash. They can be restored within 30 days."

beforeEach(() => {
  vi.mocked(getClients).mockReset().mockResolvedValue(ok([NORTHWIND]))
  treeReload.mockReset()
})

describe("ClientsView — help tips", () => {
  it("puts the page subtitle in the Brands title's tip", async () => {
    render(<ClientsView />)
    await screen.findByText("Northwind")
    expect(screen.getByRole("button", { name: "About Brands" })).toHaveAccessibleDescription(
      "Agency brands, projects and shared resources."
    )
    expect(screen.getByText("Agency brands, projects and shared resources.")).not.toBeVisible()
    expect(screen.getByText("1 brand")).toBeVisible()
  })

  it("the selection bar: the count stays, what Delete does is in the tip and on the Delete button", async () => {
    render(<ClientsView />)
    await screen.findByText("Northwind")
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0])
    expect(await screen.findByText("1 brand selected")).toBeVisible()
    expect(screen.getByRole("button", { name: "About deleting brands" })).toHaveAccessibleDescription(DELETE_HELP)
    expect(screen.getByRole("button", { name: "Delete" })).toHaveAccessibleDescription(DELETE_HELP)
    expect(screen.getByText(DELETE_HELP)).not.toBeVisible()
  })

  it("asks before the selection's Delete moves brands to Trash (BUG-S2-023)", async () => {
    vi.mocked(deleteClient).mockReset().mockResolvedValue(ok(null as never))
    render(<ClientsView />)
    await screen.findByText("Northwind")
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0])
    await screen.findByText("1 brand selected")

    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    expect(await screen.findByRole("heading", { name: "Delete this brand?" })).toBeVisible()
    expect(deleteClient).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(deleteClient).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(deleteClient).toHaveBeenCalledWith("ws-1", 7))
  })

  // BUG-S4-001: the Brands page's changes must reach the shared tree, or a new brand's own page says "Project not found".
  it("reloads the shared client tree after a change made on this page", async () => {
    vi.mocked(deleteClient).mockReset().mockResolvedValue(ok(null as never))
    render(<ClientsView />)
    await screen.findByText("Northwind")
    expect(treeReload).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0])
    await screen.findByText("1 brand selected")
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(deleteClient).toHaveBeenCalledWith("ws-1", 7))
    await waitFor(() => expect(treeReload).toHaveBeenCalled())
  })
})
