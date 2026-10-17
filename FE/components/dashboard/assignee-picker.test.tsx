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
