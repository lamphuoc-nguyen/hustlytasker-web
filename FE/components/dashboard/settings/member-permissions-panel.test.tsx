import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { AccessPermission, MyAccessResponse, MemberAccessResponse } from "@/lib/api"
import { getMembersAccess, resetMemberAccess, setMemberAccess } from "@/lib/api/access"
import MemberPermissionsPanel, { ownBlockedReason } from "./member-permissions-panel"

const state = vi.hoisted(() => ({ access: null as MyAccessResponse | null, refresh: vi.fn(), reload: vi.fn() }))
vi.mock("@/lib/api/access", () => ({ getMembersAccess: vi.fn(), resetMemberAccess: vi.fn(), setMemberAccess: vi.fn(),
  revokeDelegation: vi.fn(), setDelegation: vi.fn(), setManagedProjects: vi.fn() }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ access: state.access, refreshAccess: state.refresh }) }))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ reload: state.reload, byId: new Map([
  [1, { id: 1, name: "Allowed", parentId: null }], [2, { id: 2, name: "Outside", parentId: null }],
  [3, { id: 3, name: "Campaign", parentId: 1 }],
]) }) }))
const keys: AccessPermission[] = ["VIEW_WORKLOAD", "VIEW_CALENDAR", "VIEW_ANALYTICS", "VIEW_MONEY", "EDIT_BRIEF", "EDIT_LINKS", "EDIT_CONTACTS"]
function member(id: string): MemberAccessResponse {
  return { userId: id, name: id, username: id, avatarUrl: null, role: "MEMBER", businessRole: "EDITOR", managedProjectIds: [], delegation: null,
    permissions: Object.fromEntries(keys.map((key) => [key, { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT", ownerRow: null, delegatedRow: null }])) }
}
const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })
beforeEach(() => {
  vi.clearAllMocks()
  state.access = { role: "OWNER", businessRole: "OWNER", managedProjectIds: [], delegation: null,
    permissions: Object.fromEntries(keys.map((key) => [key, { mode: "WORKSPACE", clientIds: [], source: "OWNER" }])) as unknown as MyAccessResponse["permissions"] }
  vi.mocked(getMembersAccess).mockResolvedValue(ok([member("Editor A"), member("Editor B")]))
  vi.mocked(setMemberAccess).mockResolvedValue(ok(member("Editor A")))
  vi.mocked(resetMemberAccess).mockResolvedValue(ok(member("Editor A")))
})
function row(select: HTMLElement) { return within(select.closest(".grid") as HTMLElement) }

describe("Individual permissions", () => {
  it("saves an explicit Off for one editor without changing the other", async () => {
    render(<MemberPermissionsPanel workspaceId="ws" />)
    fireEvent.click(await screen.findByText("Editor A · Editor"))
    const control = screen.getByLabelText("Editor A: Workload")
    fireEvent.change(control, { target: { value: "OFF" } })
    fireEvent.click(row(control).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(setMemberAccess).toHaveBeenCalledExactlyOnceWith("ws", "Editor A", "VIEW_WORKLOAD", { mode: "OFF" }))
    expect(resetMemberAccess).not.toHaveBeenCalled()
  })

  it("Use role default removes the Owner override instead of writing Off", async () => {
    const editor = member("Editor A")
    editor.permissions.VIEW_WORKLOAD!.ownerRow = { mode: "OFF", clientIds: [], source: "OWNER_DIRECT", grantedById: "owner", delegationId: null, active: null, updatedAt: null }
    vi.mocked(getMembersAccess).mockResolvedValue(ok([editor]))
    render(<MemberPermissionsPanel workspaceId="ws" />)
    fireEvent.click(await screen.findByText("Editor A · Editor"))
    const control = screen.getByLabelText("Editor A: Workload")
    fireEvent.change(control, { target: { value: "DEFAULT" } })
    fireEvent.click(row(control).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(resetMemberAccess).toHaveBeenCalledExactlyOnceWith("ws", "Editor A", "VIEW_WORKLOAD"))
    expect(setMemberAccess).not.toHaveBeenCalled()
  })

  it("a delegated Supervisor only sees allowed keys and projects, with no workspace grant option", async () => {
    state.access!.role = "ADMIN"; state.access!.businessRole = "SUPERVISOR"
    state.access!.permissions.VIEW_WORKLOAD = { mode: "PROJECTS", clientIds: [1, 3], source: "OWNER" }
    state.access!.delegation = { id: "d", allowedPermissions: ["VIEW_WORKLOAD"], maxMode: "PROJECTS", clientIds: [1], allEditors: true, editorUserIds: [], grantedById: "owner", updatedAt: null }
    render(<MemberPermissionsPanel workspaceId="ws" />)
    fireEvent.click(await screen.findByText("Editor A · Editor"))
    const control = screen.getByLabelText("Editor A: Workload")
    expect(within(control).queryByRole("option", { name: "Whole folder" })).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Editor A: Money")).not.toBeInTheDocument()
    fireEvent.change(control, { target: { value: "PROJECTS" } })
    expect(row(control).getByLabelText("Allowed")).toBeInTheDocument()
    expect(row(control).queryByLabelText("Outside")).not.toBeInTheDocument()
    fireEvent.click(row(control).getByLabelText("Allowed / Campaign"))
    fireEvent.click(row(control).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(setMemberAccess).toHaveBeenCalledWith("ws", "Editor A", "VIEW_WORKLOAD", { mode: "PROJECTS", clientIds: [3] }))
  })

  it("removes the panel immediately when delegation is revoked", async () => {
    const { rerender } = render(<MemberPermissionsPanel workspaceId="ws" />)
    await screen.findByText("Editor A · Editor")
    state.access = { ...state.access!, role: "ADMIN", businessRole: "SUPERVISOR", delegation: null }
    rerender(<MemberPermissionsPanel workspaceId="ws" />)
    expect(screen.queryByRole("region", { name: "Individual permissions" })).not.toBeInTheDocument()
    expect(screen.queryByText("Editor A · Editor")).not.toBeInTheDocument()
  })
})

/**
 * QA S6 (BUG-S6-011, follow-up). The first draft of this sentence said one thing in every case: it blamed the
 * caller's own projects and told them to pick projects instead. Checked on the UI against a delegation capped at
 * OWN, picking projects was shut too, so the advice pointed at a door that wasn't there.
 */
describe("ownBlockedReason", () => {
  it("blames the caller's own projects only when their reach really is bounded", () => {
    expect(ownBlockedReason(false, true)).toMatch(/projects outside your own/)
    expect(ownBlockedReason(true, true)).not.toMatch(/projects outside your own/)
    expect(ownBlockedReason(true, true)).toMatch(/more than the Owner lets you hand out/)
  })

  it("only says to pick projects when projects can actually be picked", () => {
    expect(ownBlockedReason(false, true)).toMatch(/Pick the projects instead/)
    expect(ownBlockedReason(false, false)).not.toMatch(/Pick the projects/)
    expect(ownBlockedReason(false, false)).toMatch(/Only the Owner can give them that/)
  })

  it("names a way forward in every case", () => {
    for (const unbounded of [true, false]) {
      for (const canProjects of [true, false]) {
        expect(ownBlockedReason(unbounded, canProjects)).toMatch(/Owner/)
      }
    }
  })
})
