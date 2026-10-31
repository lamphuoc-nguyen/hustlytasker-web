import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { getClientShareLinks, inviteToWorkspace } from "@/lib/api"
import type { ClientShareLinkResponse } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import ShareProjectDialog from "./share-project-dialog"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Share prints the sections, the people, the links and their states; who
// sees what, how guest links go out, what a link covers and why a live link can't be copied again sit behind (?) tips.
// The consequence lines (what Save will do, older live links) stay printed.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getClientShareLinks: vi.fn(), inviteToWorkspace: vi.fn() }
})
// The access check has its own test.
vi.mock("@/components/dashboard/project/project-access-check", () => ({ default: () => null }))

const LIVE: ClientShareLinkResponse = {
  id: "l-1",
  clientId: 12,
  url: null,
  createdAt: "2026-10-01T00:00:00Z",
  revokedAt: null,
  expiresAt: null,
  lastAccessedAt: null,
  accessCount: 0,
  role: "VIEWER",
  guestEmail: null,
}

function renderShare(props: Partial<React.ComponentProps<typeof ShareProjectDialog>> = {}) {
  return render(
    <ShareProjectDialog
      open
      onOpenChange={vi.fn()}
      workspaceId="ws-1"
      projectId={12}
      projectName="Northstar"
      members={[]}
      tasks={[]}
      isBrand
      campaigns={["Launch"]}
      {...props}
    />
  )
}

function tip(dialog: HTMLElement, name: string) {
  return within(dialog).getByRole("button", { name })
}

beforeEach(() => {
  vi.mocked(getClientShareLinks).mockReset().mockResolvedValue({ code: 200, message: "OK", data: [] })
})

describe("Share project — help tips", () => {
  it("moves the section explanations into the (?) after each heading", async () => {
    renderShare()
    const dialog = await screen.findByRole("dialog")
    // UX WP0.5: who sees which project, as the server scopes it (API crm/service/impl/EditorClientScope).
    const members =
      "Owners and Supervisors see every project in this folder. Editors see the projects that hold their tasks, plus any project shared with them."
    const guests = "Each guest gets their own link by email — naming the project, the role and its 30-day expiry."

    expect(tip(dialog, "About Project members")).toHaveAccessibleDescription(members)
    expect(within(dialog).getByText(members)).not.toBeVisible()
    expect(tip(dialog, "About Project guests")).toHaveAccessibleDescription(guests)
    expect(within(dialog).getByText(guests)).not.toBeVisible()
    // What Save is about to do stays printed.
    await waitFor(() => expect(within(dialog).getByText("Save keeps this project on members and guests only.")).toBeVisible())
  })

  it("what a link covers stays printed; why — campaigns added later, a folder can't be shared — is its (?)", async () => {
    renderShare({ folderName: "October" })
    const dialog = await screen.findByRole("dialog")

    expect(within(dialog).getByText(/A link here covers/)).toHaveTextContent("A link here covers Northstar and its 1 campaign (Launch).")
    const scope = tip(dialog, "About what a link covers")
    expect(scope).toHaveAccessibleDescription(
      "Campaigns added later are covered too. You're in the October sub project. Sub projects sort your team's tasks and never appear on a client link, so a sub project can't be shared by itself."
    )
  })

  it("a campaign outside any folder has nothing to explain about its scope", async () => {
    renderShare({ isBrand: false, campaigns: [] })
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText(/A link here covers/)).toHaveTextContent("A link here covers Northstar only — not the rest of its brand.")
    expect(within(dialog).queryByRole("button", { name: "About what a link covers" })).not.toBeInTheDocument()
  })

  it("a live link: its state stays printed, why it can't be copied again is its (?)", async () => {
    vi.mocked(getClientShareLinks).mockResolvedValue({ code: 200, message: "OK", data: [LIVE] })
    renderShare()
    const dialog = await screen.findByRole("dialog")
    const why = "Its address is only shown when it's created — recreate it to get one to copy (the old one stops working)."

    expect(await within(dialog).findByText(/A link is live\./)).toBeVisible()
    expect(tip(dialog, "About the live link")).toHaveAccessibleDescription(why)
    expect(within(dialog).getByText(why)).not.toBeVisible()
  })

  it("inviting an Editor never promises them every project (VX-R10)", async () => {
    vi.mocked(inviteToWorkspace).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { directAdd: true },
    } as Awaited<ReturnType<typeof inviteToWorkspace>>)
    const add = vi.spyOn(toast, "add")
    renderShare()
    const dialog = await screen.findByRole("dialog")

    fireEvent.change(within(dialog).getByPlaceholderText("Search by name, or type an email to invite"), {
      target: { value: "mia@example.test" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Invite" }))

    await waitFor(() =>
      expect(add).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "success",
          description: "This adds them to the folder. They see this project once it holds a task of theirs, or once you grant it in member permissions.",
        })
      )
    )
    expect(inviteToWorkspace).toHaveBeenCalledWith("ws-1", { usernameOrEmail: "mia@example.test", role: "MEMBER" })
    for (const [arg] of add.mock.calls) expect(JSON.stringify(arg)).not.toMatch(/every project/)
    add.mockRestore()
  })

  it("the member search still takes the focus as the dialog opens, not a (?) above it", async () => {
    renderShare()
    const dialog = await screen.findByRole("dialog")
    await waitFor(() =>
      expect(within(dialog).getByPlaceholderText("Search by name, or type an email to invite")).toHaveFocus()
    )
  })
})
