import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"
import AssigneePicker from "./assignee-picker"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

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
