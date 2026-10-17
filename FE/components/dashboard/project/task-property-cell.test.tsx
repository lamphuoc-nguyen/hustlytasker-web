import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import TaskPropertyCell, { type PropertyColumn } from "./task-property-cell"
import { updateTask, type TaskListItemResponse } from "@/lib/api"
import { getTaskResources, addTaskResource } from "@/lib/api/task-resources"
import { changeTaskTag, getMyTags } from "@/lib/api/tags"

vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), updateTask: vi.fn() }))
vi.mock("@/lib/api/task-resources", () => ({ getTaskResources: vi.fn(), addTaskResource: vi.fn(), removeTaskResource: vi.fn() }))
vi.mock("@/lib/api/tags", () => ({ changeTaskTag: vi.fn(), getMyTags: vi.fn() }))

const first = { id: "a", title: "First", version: 2, workspaceId: "ws", notesEn: "<p>First note</p>", tags: [{ id: "shared", name: "Shared" }] } as TaskListItemResponse
const second = { id: "b", title: "Second", version: 7, workspaceId: "ws", notesEn: "<p>Second note</p>", tags: [{ id: "other", name: "Other tag" }] } as TaskListItemResponse
const reload = vi.fn()
function setup(column: PropertyColumn, label: string, canEdit = true) {
  const view = render(<TaskPropertyCell column={column} label={label} task={first} targets={[first,second]} members={[]} canEdit={canEdit} onReload={reload} />)
  fireEvent.click(screen.getByRole("button", { name: `${canEdit ? "Edit" : "View"} ${label}` }))
  return view
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(updateTask).mockResolvedValue({ data: {} } as never)
  vi.mocked(getMyTags).mockResolvedValue({ data: [{ id: "shared", name: "Shared" }] } as never)
  vi.mocked(changeTaskTag).mockResolvedValue({ data: [] } as never)
  vi.mocked(getTaskResources).mockResolvedValue({ data: [{ id: "old", slot: "BROLLS", kind: "URL", url: "https://example.com/old" }] } as never)
  vi.mocked(addTaskResource).mockResolvedValue({ data: {} } as never)
})

describe("table property editors", () => {
  it("keeps cross-folder resource text additive while disabling shared file IDs", async () => {
    render(<TaskPropertyCell column="brolls" label="B-rolls" task={first} targets={[first, { ...second, workspaceId: "other-folder" }]}
      members={[]} canEdit onReload={reload} project={{ id: 1, name: "Project" }} />)
    fireEvent.click(screen.getByRole("button", { name: "Edit B-rolls" }))
    expect(screen.queryByRole("button", { name: "Upload files" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Pick from Storage" })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole("textbox", { name: "B-rolls text or link" }), { target: { value: "Shared note" } })
    fireEvent.click(screen.getByRole("button", { name: "Add" }))
    await waitFor(() => expect(addTaskResource).toHaveBeenCalledTimes(2))
    expect(vi.mocked(addTaskResource).mock.calls.map(call => call[0])).toEqual(["a", "b"])
  })

  it("does not read or apply workspace-bound tags across folders", () => {
    render(<TaskPropertyCell column="tags" label="Tags" task={first} targets={[first, { ...second, workspaceId: "other-folder" }]}
      members={[]} canEdit onReload={reload} />)
    fireEvent.click(screen.getByRole("button", { name: "Edit Tags" }))
    expect(screen.getByText("Select tasks from one folder to change their tags.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Shared (1/2)" })).toBeDisabled()
    expect(getMyTags).not.toHaveBeenCalled()
    expect(changeTaskTag).not.toHaveBeenCalled()
  })

  it("edits rich notes on every selected task without sending other properties", async () => {
    setup("notes", "Notes")
    const editor = document.querySelector('[contenteditable="true"]') as HTMLElement
    expect(editor).toHaveTextContent("First note")
    editor.innerHTML = "<p><strong>Shared instruction</strong></p>"
    fireEvent.input(editor)
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(updateTask).mock.calls).toEqual([
      ["a", { notesEn: "<p><strong>Shared instruction</strong></p>", notesVi: "", version: 2 }],
      ["b", { notesEn: "<p><strong>Shared instruction</strong></p>", notesVi: "", version: 7 }],
    ])
  })
  it.each(["https://example.com/new", "Cảnh B-roll do khách gửi"])("appends typed resource content to the whole selection: %s", async content => {
    setup("brolls", "B-rolls")
    fireEvent.change(screen.getByRole("textbox", { name: "B-rolls text or link" }), { target: { value: content } })
    fireEvent.click(screen.getByRole("button", { name: "Add" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(addTaskResource).mock.calls).toEqual([
      ["a", { slot: "BROLLS", kind: "URL", url: content }],
      ["b", { slot: "BROLLS", kind: "URL", url: content }],
    ])
    expect(updateTask).not.toHaveBeenCalled()
  })
  it("adds a partially selected tag without replacing other tags", async () => {
    setup("tags", "Tags")
    fireEvent.click(await screen.findByRole("button", { name: "Shared (1/2)" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(changeTaskTag).mock.calls).toEqual([["a", "shared", true], ["b", "shared", true]])
    expect(updateTask).not.toHaveBeenCalled()
  })
  it("lets a reader inspect notes without an editable surface or save button", () => {
    setup("notes", "Notes", false)
    expect(document.querySelector('[contenteditable="true"]')).toBeNull()
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument()
    expect(updateTask).not.toHaveBeenCalled()
  })
})
