import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ApiResponse, ClientContactResponse, ClientInviteResponse } from "@/lib/api"
import { getClientContacts, getClientInvites } from "@/lib/api"
import { InviteClientDialog, InviteClientMenuItem } from "./invite-client-dialog"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Share → Invite client prints names, states and actions; what the row,
 * the dialog and revoking do sit behind a (?) next to their titles.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getClientContacts: vi.fn(),
    getClientInvites: vi.fn(),
    getFolderResources: vi.fn(),
    createClientInvites: vi.fn(),
    revokeClientInvite: vi.fn(),
  }
})

const permissions = vi.hoisted(() => ({ canEditContacts: true }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaceId: "ws-1", workspaceRole: "OWNER", access: null }),
}))
vi.mock("@/lib/access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/access")>()),
  canEdit: () => permissions.canEditContacts,
}))
vi.mock("@/components/dashboard/client-contacts/client-contacts-sheet", () => ({
  ClientContactsSheet: ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) =>
    open ? (
      <button type="button" onClick={() => onOpenChange(false)}>
        Close contacts
      </button>
    ) : null,
}))

vi.mock("@/lib/hooks/use-client-tree", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-client-tree")>()
  return {
    ...actual,
    useClientTree: () => ({
      byId: new Map([[7, { id: 7, name: "Northwind", parentId: null, raw: { brandKind: "CLIENT" } }]]),
    }),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const CONTACT = {
  id: "c-1",
  clientId: 7,
  projectId: null,
  name: "Linh Tran",
  email: "linh@northwind.test",
  phoneE164: null,
  slackWebhookConfigured: false,
  slackWebhookLast4: null,
  emailEnabled: true,
  whatsappEnabled: false,
  slackEnabled: false,
  emailUnsubscribed: false,
  note: null,
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
  archivedAt: null,
} satisfies ClientContactResponse

const INVITE = {
  id: "i-1",
  taskId: "t-1",
  contactId: "c-1",
  contactName: "Linh Tran",
  contactProjectId: null,
  channels: ["EMAIL"],
  status: "ACTIVE",
  reused: null,
  createdById: "u-1",
  createdAt: "2026-10-10T00:00:00Z",
  lastOpenedAt: null,
  revokedAt: null,
} satisfies ClientInviteResponse

const DIALOG_HELP = "Each person gets their own link. They don't need to type anything."
const REVOKE_HELP =
  "Revoking stops their personal link. If they already opened it, they may still have the task's client review link until a new cut replaces it."

beforeEach(() => {
  vi.mocked(getClientContacts).mockReset().mockResolvedValue(ok([CONTACT]))
  vi.mocked(getClientInvites).mockReset().mockResolvedValue(ok([INVITE]))
})

describe("Invite client — no contacts yet", () => {
  it("adds one right here, and comes back to the list with them in it", async () => {
    permissions.canEditContacts = true
    vi.mocked(getClientContacts).mockResolvedValueOnce(ok([]))
    vi.mocked(getClientInvites).mockResolvedValue(ok([]))
    render(<InviteClientDialog open onOpenChange={vi.fn()} taskId="t-1" clientId={7} />)

    fireEvent.click(await screen.findByRole("button", { name: "Add a contact" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Close contacts" }))

    expect(await screen.findByText(CONTACT.name)).toBeVisible()
  })

  it("someone who can't edit contacts is told who can, and sent nowhere", async () => {
    permissions.canEditContacts = false
    vi.mocked(getClientContacts).mockResolvedValueOnce(ok([]))
    vi.mocked(getClientInvites).mockResolvedValue(ok([]))
    render(<InviteClientDialog open onOpenChange={vi.fn()} taskId="t-1" clientId={7} />)

    expect(await screen.findByText(/Ask someone who can edit/)).toBeVisible()
    expect(screen.queryByRole("link")).toBeNull()
    expect(screen.queryByRole("button", { name: "Add a contact" })).toBeNull()
    permissions.canEditContacts = true
  })
})

describe("Invite client — help tips", () => {
  it("the Share menu row: one line with a (?); the (?) doesn't open the dialog, the row does", () => {
    const onSelect = vi.fn()
    render(<InviteClientMenuItem clientId={7} onSelect={onSelect} />)
    const help = "Send people at the client their own review link."
    const row = screen.getByRole("button", { name: "Invite client" })
    expect(row).toHaveAccessibleDescription(help)
    expect(screen.getByRole("button", { name: "About Invite client" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "About Invite client" }))
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.click(row)
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it("the dialog: its subtitle sits behind the title's (?) and still describes it; revoking is explained under Invited", async () => {
    render(<InviteClientDialog open onOpenChange={vi.fn()} taskId="t-1" clientId={7} />)
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveAccessibleDescription(DIALOG_HELP)
    expect(screen.getByRole("button", { name: "About Invite client" })).toHaveAccessibleDescription(DIALOG_HELP)
    expect(screen.getByText(DIALOG_HELP, { selector: "[data-slot=dialog-description]" })).toHaveClass("sr-only")

    expect(await screen.findByRole("heading", { name: "Invited" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About revoking an invite" })).toHaveAccessibleDescription(REVOKE_HELP)
    expect(screen.getByText(REVOKE_HELP)).not.toBeVisible()
    // States stay printed.
    expect(screen.getByText("Everyone here is already invited.")).toBeVisible()
    expect(screen.getByText("Not opened")).toBeVisible()
  })
})
