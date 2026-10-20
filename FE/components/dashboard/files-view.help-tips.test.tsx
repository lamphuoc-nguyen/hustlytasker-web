import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { RECENTLY_DELETED_HELP } from "@/components/dashboard/files/files-panels"
import FilesView from "./files-view"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Storage prints its title; what the page is for — and, in Recently
// Deleted, how a restore works — sits behind the (?) after the title instead of a line under it.

const state = vi.hoisted(() => ({ role: "OWNER", search: new URLSearchParams() }))

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/files",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => state.search,
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    workspaceId: "ws-1",
    workspaceRole: state.role,
    profile: { id: "p-1", name: "Northstar", role: "OWNER" },
    loading: false,
  }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({
  useClientTree: () => ({ roots: [], clients: [], byId: new Map(), loading: false, enabled: true }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "u-1" } }) }))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  // Every read stays pending: this test is about the page's title, not its contents.
  const pending = () => new Promise<never>(() => {})
  const api: Record<string, unknown> = { ...actual }
  for (const [name, value] of Object.entries(actual)) {
    if (typeof value === "function" && /^(get|list|search)/.test(name)) api[name] = vi.fn(pending)
  }
  return api
})

beforeEach(() => {
  state.role = "OWNER"
  state.search = new URLSearchParams()
})

describe("Storage — the title's (?)", () => {
  it("admins: where cleaned files go is the tip, not a printed line", () => {
    render(<FilesView />)
    const help = "Everything you clean goes to Trash first — restore it from there before it's deleted for good."
    expect(screen.getByRole("heading", { name: "Storage Management" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Storage Management" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })

  it("editors: what they can see and where to upload is the tip", () => {
    state.role = "MEMBER"
    render(<FilesView />)
    const help = "Files of your projects and tasks. Open one of your folders to upload into it."
    expect(screen.getByRole("button", { name: "About Storage Management" })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
  })

  it("Recently Deleted: how a restore works is the title's tip", () => {
    state.search = new URLSearchParams("section=trash")
    render(<FilesView />)
    expect(screen.getByRole("heading", { name: "Recently Deleted" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Recently Deleted" })).toHaveAccessibleDescription(RECENTLY_DELETED_HELP)
  })
})
