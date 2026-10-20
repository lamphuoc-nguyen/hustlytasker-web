import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, ClientContactResponse } from "@/lib/api"
import { getClientContacts } from "@/lib/api"
import { ClientContactsSection } from "./client-contacts-section"
import { ClientContactsSheet } from "./client-contacts-sheet"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the contacts directory prints its list and states; what it is for sits
 * behind the (?) after the "Client contacts" heading — the section's own when framed, the sheet's header otherwise.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getClientContacts: vi.fn() }
})

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    workspaceRole: "OWNER",
    access: { permissions: { EDIT_CONTACTS: { mode: "WORKSPACE", clientIds: [] } } },
  }),
}))

vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()
  return { ...actual, useClientTree: () => ({ byId: new Map() }) }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const PURPOSE = "Who at Northwind hears about their tasks, and how. Invite them to a task from Share → Invite client."
const EMPTY_HELP = "Add the people at Northwind who review your work — each one gets their own review link."

beforeEach(() => {
  vi.mocked(getClientContacts).mockReset().mockResolvedValue(ok<ClientContactResponse[]>([]))
})

describe("Client contacts — help tips", () => {
  it("framed: the heading's (?) holds what the directory is for; the empty state keeps its line and its action", async () => {
    render(
      <ClientContactsSection workspaceId="ws-1" clientId={7} brandName="Northwind" projects={[]} defaultProjectId={null} />
    )
    expect(await screen.findByText("No contacts yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Add contact" })).toBeVisible()
    const tip = screen.getByRole("button", { name: "About Client contacts" })
    expect(tip).toHaveAccessibleDescription(`${PURPOSE} ${EMPTY_HELP}`)
    expect(screen.getByText(PURPOSE, { exact: false })).not.toBeVisible()
  })

  it("in the project page's sheet: the tip sits after the sheet's title, and the body prints no explanation", async () => {
    render(
      <ClientContactsSheet
        open
        onOpenChange={vi.fn()}
        workspaceId="ws-1"
        clientId={7}
        pageName="Spring campaign"
        brandName="Northwind"
        projects={[]}
        defaultProjectId={null}
      />
    )
    expect(await screen.findByText("No contacts yet.")).toBeVisible()
    expect(screen.getByText("Spring campaign")).toBeVisible()
    const tips = screen.getAllByRole("button", { name: "About Client contacts" })
    expect(tips).toHaveLength(1)
    expect(tips[0]).toHaveAccessibleDescription(`${PURPOSE} ${EMPTY_HELP}`)
    expect(screen.getByText(PURPOSE, { exact: false })).not.toBeVisible()
    expect(screen.getByRole("button", { name: "Add contact" })).toBeVisible()
  })
})
