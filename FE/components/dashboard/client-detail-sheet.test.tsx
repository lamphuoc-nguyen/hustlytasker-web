import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, ClientResponse, PageResponse, TaskListItemResponse } from "@/lib/api"
import { getClientContacts, getClientInvoices, getClientPayments, getTasks } from "@/lib/api"
import ClientDetailSheet from "./client-detail-sheet"

// Only the reads the sheet makes on open are replaced; types and everything else in the API module stay real.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getTasks: vi.fn(),
    getTask: vi.fn(),
    getClientInvoices: vi.fn(),
    getClientPayments: vi.fn(),
    getClientContacts: vi.fn(),
    // Round C: the Billing history's period filter reads the period list — a workspace without any period here.
    listPayrollPeriods: vi.fn(async () => ({
      code: 200,
      message: "Success",
      data: { periods: [], defaultPeriodId: null, suggestedName: "October 2026", tasksWithoutPeriodCount: 0 },
    })),
  }
})

// A workspace owner: the contacts section only renders for workspace admins.
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { role: "OWNER" }, workspaceRole: "OWNER", access: { permissions: { VIEW_MONEY: { mode: "WORKSPACE", clientIds: [] } } } }),
}))

const tree = vi.hoisted(() => ({ byId: new Map<number, unknown>() }))
vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()
  return { ...actual, useClientTree: () => tree }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function page<T>(content: T[]): PageResponse<T> {
  return {
    content,
    totalElements: content.length,
    totalPages: 1,
    number: 0,
    size: content.length,
    first: true,
    last: true,
    empty: content.length === 0,
  }
}

function client(id: number, name: string, overrides: Partial<ClientResponse> = {}): ClientResponse {
  return {
    id,
    name,
    parentId: null,
    status: "ACTIVE" as ClientResponse["status"],
    tier: "A" as ClientResponse["tier"],
    inputQuality: 4,
    paymentRating: 4,
    depositBalance: 0,
    acceptsRequests: false,
    brandFolderId: null,
    brandKind: "CLIENT" as ClientResponse["brandKind"],
    subsidiaries: null,
    ...overrides,
  }
}

/** Lumen Agency: a brand with two sub-brands — the repro of the triple "Client contacts" section. */
const LUMEN = client(1, "Lumen Agency", {
  subsidiaries: [client(11, "Lumen Spring", { parentId: 1 }), client(12, "Lumen Autumn", { parentId: 1 })],
})
const NORTHWIND = client(2, "Northwind")

beforeEach(() => {
  tree.byId = new Map(
    [LUMEN, ...(LUMEN.subsidiaries ?? []), NORTHWIND].map((c) => [
      c.id,
      { id: c.id, name: c.name, parentId: c.parentId, raw: { brandKind: c.brandKind } },
    ])
  )
  vi.mocked(getTasks).mockReset().mockResolvedValue(ok(page<TaskListItemResponse>([])))
  vi.mocked(getClientInvoices).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getClientPayments).mockReset().mockResolvedValue(ok([]))
  vi.mocked(getClientContacts).mockReset().mockResolvedValue(ok([]))
})

/** Every "Client contacts" panel in the document — the sheet portals into body, so query the whole document. */
function contactsHeadings() {
  return screen.queryAllByRole("heading", { name: "Client contacts" })
}

/** The empty directory: a short line on the face, the brand's own sentence in the heading's (?) (help tips). */
async function emptyContactsFor(brand: string) {
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "About Client contacts" })).toHaveAccessibleDescription(
      expect.stringContaining(`Add the people at ${brand} who review your work`)
    )
  )
  expect(screen.getByText("No contacts yet.")).toBeVisible()
  expect(screen.getByText(new RegExp(`Add the people at ${brand}`))).not.toBeVisible()
}

describe("ClientDetailSheet — Client contacts", () => {
  it("shows the section once, after the sheet's own loads re-render it", async () => {
    render(<ClientDetailSheet client={LUMEN} onOpenChange={() => {}} workspaceId="ws-1" />)

    // Tasks, invoices and payments each land in their own render of the sheet; the contacts list loads too.
    await waitFor(() => expect(screen.queryByText("Loading tasks...")).not.toBeInTheDocument())
    await waitFor(() => expect(screen.queryByText("Loading invoices...")).not.toBeInTheDocument())
    await screen.findByText("No contacts yet.")
    await emptyContactsFor("Lumen Agency")

    expect(contactsHeadings()).toHaveLength(1)
    expect(screen.queryAllByLabelText("Loading contacts")).toHaveLength(0)
  })

  it("still shows it once after the sheet moves to another brand", async () => {
    const { rerender } = render(<ClientDetailSheet client={LUMEN} onOpenChange={() => {}} workspaceId="ws-1" />)
    await screen.findByText("No contacts yet.")
    await emptyContactsFor("Lumen Agency")

    rerender(<ClientDetailSheet client={NORTHWIND} onOpenChange={() => {}} workspaceId="ws-1" />)
    await emptyContactsFor("Northwind")
    await waitFor(() => expect(screen.queryByText("Loading tasks...")).not.toBeInTheDocument())

    expect(contactsHeadings()).toHaveLength(1)
    expect(screen.queryByText(/Add the people at Lumen Agency/)).not.toBeInTheDocument()
  })
})
