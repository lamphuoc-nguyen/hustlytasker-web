import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { setClientBrief } from "@/lib/api"
import type { ClientBriefResponse } from "@/lib/api"
import ProjectBriefSheet from "./project-brief-sheet"

vi.mock("@/lib/api", () => ({ setClientBrief: vi.fn() }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "editor" } }) }))
vi.mock("@/components/dashboard/create-task/notes-editor", () => ({
  default: ({ value, onChange, disabled }: { value: string | null; onChange: (value: string) => void; disabled: boolean }) =>
    <textarea aria-label="Brief content" value={value ?? ""} disabled={disabled} onChange={(event) => onChange(event.target.value)} />,
}))

const brief: ClientBriefResponse = { clientId: 1, brief: "Existing brief", revision: 4, updatedAt: null, updatedById: null }
const props = { open: true, onOpenChange: vi.fn(), workspaceId: "ws", clientId: 1, projectName: "Project A",
  brief, onBriefChange: vi.fn(), canEdit: true, updatedByName: null }

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  vi.mocked(setClientBrief).mockResolvedValue({ code: 200, message: "OK", data: { ...brief, brief: "Updated brief", revision: 5 } })
})

describe("Brief permission and autosave controls", () => {
  it("renders a read-only brief when this person has no edit grant", () => {
    render(<ProjectBriefSheet {...props} canEdit={false} />)
    expect(screen.getByText("Existing brief")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument()
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
    expect(setClientBrief).not.toHaveBeenCalled()
  })

  it("saves on blur using the revision received for this workspace", async () => {
    render(<ProjectBriefSheet {...props} />)
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument()
    const input = screen.getByRole("textbox", { name: "Brief content" })
    fireEvent.change(input, { target: { value: "Updated brief" } })
    fireEvent.blur(input)
    await waitFor(() => expect(setClientBrief).toHaveBeenCalledWith("ws", 1, "Updated brief", 4, false, undefined))
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved"))
  })

  it("disables an open editor and cancels a queued save when its edit grant is revoked", () => {
    const view = render(<ProjectBriefSheet {...props} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Unsaved work" } })
    view.rerender(<ProjectBriefSheet {...props} canEdit={false} />)
    expect(screen.getByRole("textbox")).toBeDisabled()
    fireEvent.blur(screen.getByRole("textbox"))
    expect(setClientBrief).not.toHaveBeenCalled()
  })
  it("saves a folder brief to that folder and keeps its draft separate from the project", async () => {
    render(<ProjectBriefSheet {...props} folderId="folder-a" />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Folder brief" } })
    fireEvent.blur(screen.getByRole("textbox"))
    await waitFor(() => expect(setClientBrief).toHaveBeenCalledWith("ws", 1, "Folder brief", 4, false, "folder-a"))
  })

})

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): what a brief is for sits behind the (?) after the sheet's title.
describe("Brief — help tip", () => {
  it.each([
    [undefined, "Project brief", "project"],
    ["folder-a", "Folder brief", "folder"],
  ] as const)("folder %s: the explanation is the (?) after \"%s\", not a printed line", (folderId, title, scope) => {
    render(<ProjectBriefSheet {...props} folderId={folderId} />)
    const help = `Shared requirements for every task in this ${scope}. Task-specific asks stay in each task's Instructions.`
    expect(screen.getByRole("button", { name: `About ${title}` })).toHaveAccessibleDescription(help)
    expect(screen.getByText(help)).not.toBeVisible()
    // The save state stays printed.
    expect(screen.getByRole("status")).toHaveTextContent("Saved")
  })
})
