import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { ApiError, getAssignableOutsiders } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import AssigneePicker from "./assignee-picker"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getAssignableOutsiders: vi.fn() }
})

beforeEach(() => {
  vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue(okResponse([]))
})

describe("assignee selection across folders", () => {
  it("shows the current assignee while offering only members eligible in every selected folder", async () => {
    const member = (userId: string, displayName: string) => ({ userId, displayName, username: userId, role: "MEMBER", avatarUrl: null }) as WorkspaceMemberRow
    render(<AssigneePicker members={[member("shared", "Shared editor")]} displayMember={member("current", "Current editor")}
      value="current" onValueChange={vi.fn()} />)
    expect(screen.getByRole("combobox")).toHaveTextContent("Current editor")
    fireEvent.click(screen.getByRole("combobox"))
    const list = await screen.findByRole("listbox")
    expect(within(list).getByRole("option", { name: /Shared editor/ })).toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /Current editor/ })).not.toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /No assignee/ })).toBeInTheDocument()
  })
})

describe("D13 — a removed assignee", () => {
  const member = (userId: string, displayName: string) => ({ userId, displayName, username: userId, role: "MEMBER", avatarUrl: null }) as WorkspaceMemberRow
  const lan = { userId: "lan", name: "Lan", from: "AGENCY" as const }

  it("keeps their name on the trigger with the marker word under it, tied to the trigger for screen readers", () => {
    render(<AssigneePicker members={[member("minh", "Minh")]} removedPerson={lan} value="lan" onValueChange={vi.fn()}
      triggerClassName="h-7 w-full rounded-full px-2 text-xs" />)
    const trigger = screen.getByRole("combobox")
    expect(trigger).toHaveTextContent("Lan")
    expect(trigger).not.toHaveTextContent("No assignee")
    expect(trigger).toHaveAccessibleDescription("Removed from the agency")
    const marker = screen.getByText("Removed from the agency")
    expect(trigger).not.toContainElement(marker)
    expect(marker).toHaveClass("type-meta", "text-muted-foreground")
  })

  it("never offers them as a pick, even from a roster read before the removal; others and No assignee stay", async () => {
    const onValueChange = vi.fn()
    render(<AssigneePicker members={[member("lan", "Lan"), member("minh", "Minh")]} removedPerson={lan} value="lan"
      onValueChange={onValueChange} />)
    fireEvent.click(screen.getByRole("combobox"))
    const list = await screen.findByRole("listbox")
    expect(within(list).queryByRole("option", { name: /Lan/ })).not.toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /No assignee/ })).toBeInTheDocument()
    fireEvent.click(within(list).getByRole("option", { name: /Minh/ }))
    expect(onValueChange).toHaveBeenCalledWith("minh")
  })

  it("shows no marker once the value is someone else, and nothing changes without the server's field", () => {
    const { unmount } = render(<AssigneePicker members={[member("minh", "Minh")]} removedPerson={lan} value="minh" onValueChange={vi.fn()} />)
    expect(screen.getByRole("combobox")).toHaveTextContent("Minh")
    expect(screen.queryByText("Removed from the agency")).not.toBeInTheDocument()
    unmount()

    // An older API: the roster has no row and the task says nothing — as before, "No assignee".
    render(<AssigneePicker members={[member("minh", "Minh")]} value="lan" onValueChange={vi.fn()} />)
    expect(screen.getByRole("combobox")).toHaveTextContent("No assignee")
    expect(screen.queryByText(/Removed from|No longer in/)).not.toBeInTheDocument()
  })
})

// The shared answers live as long as the module, so each test has its own folder.
describe("the agency's people who aren't in the folder", () => {
  const member = (userId: string, displayName: string) => ({ userId, displayName, username: userId, role: "MEMBER", avatarUrl: null }) as WorkspaceMemberRow
  const outsider = (userId: string, displayName: string) => ({ userId, displayName, username: userId, avatarUrl: null })

  async function openList() {
    fireEvent.click(screen.getByRole("combobox"))
    return within(await screen.findByRole("listbox"))
  }

  it("offers them below the team once opened, says what picking does, and picks them", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(okResponse([outsider("nam", "Nam Pham")]))
    const onValueChange = vi.fn()
    render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-offer" value={null} onValueChange={onValueChange} />)
    expect(getAssignableOutsiders).not.toHaveBeenCalled()

    const list = await openList()

    const option = await list.findByRole("option", { name: /Nam Pham/ })
    expect(getAssignableOutsiders).toHaveBeenCalledWith("ws-offer")
    expect(list.getByText("Others in this agency")).toBeInTheDocument()
    expect(list.getByText("Picking someone adds them to this folder as Editor.")).toBeInTheDocument()
    expect(list.getByRole("option", { name: /Minh/ })).toBeInTheDocument()

    fireEvent.click(option)
    expect(onValueChange).toHaveBeenCalledWith("nam")
  })

  it("finds them by search, and keeps the group out of the way when nobody in it matches", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(okResponse([outsider("nam", "Nam Pham")]))
    render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-search" value={null} onValueChange={vi.fn()} />)
    const list = await openList()
    await list.findByRole("option", { name: /Nam Pham/ })

    const search = screen.getByPlaceholderText("Search members...")
    fireEvent.change(search, { target: { value: "nam" } })
    await waitFor(() => expect(list.queryByRole("option", { name: /Minh/ })).not.toBeInTheDocument())
    expect(list.getByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()

    fireEvent.change(search, { target: { value: "minh" } })
    await waitFor(() => expect(list.queryByText("Others in this agency")).not.toBeInTheDocument())
  })

  it("never lists someone twice, nor the person removed from this task", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(
      okResponse([outsider("minh", "Minh"), outsider("lan", "Lan"), outsider("nam", "Nam Pham")])
    )
    render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-dupes" removedPerson={{ userId: "lan", name: "Lan", from: "FOLDER" }}
      value="lan" onValueChange={vi.fn()} />)
    const list = await openList()
    await list.findByRole("option", { name: /Nam Pham/ })

    expect(list.getAllByRole("option", { name: /Minh/ })).toHaveLength(1)
    expect(list.queryByRole("option", { name: /Lan/ })).not.toBeInTheDocument()
  })

  it("keeps their name on the trigger once picked, before the folder's roster holds them", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(okResponse([outsider("nam", "Nam Pham")]))
    const { rerender } = render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-picked" value={null} onValueChange={vi.fn()} />)
    await (await openList()).findByRole("option", { name: /Nam Pham/ })

    rerender(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-picked" value="nam" onValueChange={vi.fn()} />)
    // The open list's search box is a combobox too: the trigger comes first.
    expect(screen.getAllByRole("combobox")[0]).toHaveTextContent("Nam Pham")
  })

  it("names someone a saved draft holds, without being opened", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue(okResponse([outsider("nam", "Nam Pham")]))
    render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-draft" value="nam" onValueChange={vi.fn()} />)

    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Nam Pham"))
  })

  it("shows the team alone when the read is refused", async () => {
    vi.mocked(getAssignableOutsiders).mockRejectedValue(new ApiError(403, "denied", 1103))
    render(<AssigneePicker members={[member("minh", "Minh")]} agencyFolderId="ws-refused" value={null} onValueChange={vi.fn()} />)
    const list = await openList()

    await waitFor(() => expect(getAssignableOutsiders).toHaveBeenCalled())
    expect(list.getByRole("option", { name: /Minh/ })).toBeInTheDocument()
    expect(list.queryByText("Others in this agency")).not.toBeInTheDocument()
  })

  it("asks nothing for a pick that has no folder: a Manager, or a selection across folders", async () => {
    render(<AssigneePicker members={[member("minh", "Minh")]} value={null} onValueChange={vi.fn()} />)
    const list = await openList()

    expect(list.getByRole("option", { name: /Minh/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
  })
})
