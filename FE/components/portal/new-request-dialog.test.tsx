import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { submitClientRequest } from "@/lib/api"
import type { PortalBrand, PortalPeriod, PortalWorkspace } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import NewRequestDialog from "./new-request-dialog"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, submitClientRequest: vi.fn() }
})

vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
})

const BRANDS: PortalBrand[] = [{ id: 7, name: "Northwind", parentId: null, acceptsRequests: true }]
/** Payroll periods of the snapshot — labels of tasks and invoices, never where a request goes. */
const PERIODS: PortalPeriod[] = [{ id: "pp-oct", name: "October 2026", workspaceId: "ws-new" }]

function givenPortal(workspaces: PortalWorkspace[]) {
  vi.mocked(usePortal).mockReturnValue({
    token: "tok",
    tasks: [],
    invoices: [],
    workspaces,
    periods: PERIODS,
    brands: BRANDS,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof usePortal>)
}

async function fillAndSend() {
  fireEvent.change(screen.getByPlaceholderText("e.g. Product launch teaser"), { target: { value: "QA teaser" } })
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: /Next/ }))
  fireEvent.click(screen.getByRole("button", { name: /Send request/ }))
}

beforeEach(() => {
  vi.mocked(submitClientRequest).mockReset().mockResolvedValue({ code: 200, message: "Success", data: {} as never })
})

describe("NewRequestDialog — files the request under a workspace (round B/C)", () => {
  it("sends the link's workspace, never a payroll period id", async () => {
    givenPortal([{ id: "ws-new", name: "Velox Production" }])
    render(<NewRequestDialog open onOpenChange={() => {}} />)

    // One workspace: nothing to pick.
    expect(screen.queryByRole("combobox", { name: "Workspace" })).not.toBeInTheDocument()
    await fillAndSend()

    await waitFor(() => expect(submitClientRequest).toHaveBeenCalled())
    expect(vi.mocked(submitClientRequest).mock.calls[0][1]).toMatchObject({ workspaceId: "ws-new", title: "QA teaser" })
  })

  it("lets the client pick among several workspaces, and previews the pick", async () => {
    givenPortal([
      { id: "ws-new", name: "Velox Production" },
      { id: "ws-old", name: "Velox Archive" },
    ])
    render(<NewRequestDialog open onOpenChange={() => {}} />)

    const picker = screen.getByRole("combobox", { name: "Workspace" })
    expect(picker).toHaveTextContent("Velox Production")
    fireEvent.click(picker)
    const option = within(await screen.findByRole("listbox")).getByRole("option", { name: "Velox Archive" })
    fireEvent.pointerDown(option)
    fireEvent.click(option)
    // No payroll period is offered here.
    expect(screen.queryByText("October 2026")).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText("e.g. Product launch teaser"), { target: { value: "QA teaser" } })
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: /Next/ }))
    expect(screen.getByText("Workspace").parentElement).toHaveTextContent("Velox Archive")
    fireEvent.click(screen.getByRole("button", { name: /Send request/ }))

    await waitFor(() => expect(submitClientRequest).toHaveBeenCalled())
    expect(vi.mocked(submitClientRequest).mock.calls[0][1]).toMatchObject({ workspaceId: "ws-old" })
  })

  it("can't go on without a workspace to file under", () => {
    givenPortal([])
    render(<NewRequestDialog open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText("e.g. Product launch teaser"), { target: { value: "QA teaser" } })
    expect(screen.getByRole("button", { name: /Next/ })).toBeDisabled()
  })
})
