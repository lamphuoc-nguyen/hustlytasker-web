import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"

import { getClientRequests } from "@/lib/api"
import type { ClientRequestSummaryResponse } from "@/lib/api"
import TaskRequestsView, { DeclineRequestsDialog, type RequestRow } from "./task-requests-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Task Requests prints its title, the count and the list; what the page
// is for, and where a decline reason shows, sit behind (?) tips. The empty state and the decline consequences stay.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    workspaceId: "ws-1",
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/components/dashboard/task-request-detail-sheet", () => ({ default: () => null }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getClientRequests: vi.fn() }
})

const REQUEST: ClientRequestSummaryResponse = {
  id: "r-1",
  clientId: null,
  title: "Launch teaser",
  videoList: null,
  desiredType: "Reel",
  desiredDeadline: null,
  status: "NEW",
  submittedVia: "SHARE_LINK",
  createdAt: "2026-10-18T09:00:00Z",
}

function answer(content: ClientRequestSummaryResponse[]) {
  vi.mocked(getClientRequests).mockResolvedValue({ code: 200, message: "OK", data: { content, last: true } } as never)
}

beforeEach(() => vi.mocked(getClientRequests).mockReset())

describe("Task Requests — help tips", () => {
  it("with requests: the page's explanation is the title's (?); the count stays printed", async () => {
    answer([REQUEST])
    render(<TaskRequestsView />)
    const help =
      "Requests your clients sent through their share links. Accepting one creates an unassigned task on the Task Board."

    await waitFor(() => expect(screen.getByText("1 pending")).toBeVisible())
    expect(screen.getByRole("heading", { name: "Task Requests" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Task Requests" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })

  it("empty: the card's subtitle is its title's (?); the empty state and its action stay", async () => {
    answer([])
    render(<TaskRequestsView />)

    expect(await screen.findByText("No pending requests")).toBeVisible()
    expect(screen.getByText("When a client submits a request from their share link, it shows up here.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Task Requests" })).toHaveAccessibleDescription(
      "Review the tasks your clients ask for."
    )
    expect(screen.getByText("Review the tasks your clients ask for.")).not.toBeVisible()
  })

  it("decline: the consequences stay printed; where the reason shows is the field's (?) and its description", async () => {
    const row: RequestRow = { ...REQUEST, clientName: "Northstar", parentClientName: null }
    render(<DeclineRequestsDialog targets={[row]} submitting={false} onClose={vi.fn()} onConfirm={vi.fn()} />)
    const dialog = await screen.findByRole("dialog")
    const where = "Shown to the client on the Requests page of their portal."

    expect(within(dialog).getByText(/from Northstar will leave your inbox/)).toBeVisible()
    const reason = within(dialog).getByRole("textbox", { name: /Reason/ })
    expect(reason).toHaveAccessibleDescription(where)
    expect(within(dialog).getByRole("button", { name: "About Reason" })).toHaveAccessibleDescription(where)
    expect(within(dialog).getByText(where)).not.toBeVisible()
    // The reason box, not the (?) beside its label, takes the focus as the dialog opens.
    await waitFor(() => expect(reason).toHaveFocus())
  })
})
