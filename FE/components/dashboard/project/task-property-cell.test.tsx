import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import TaskPropertyCell, { type PropertyColumn } from "./task-property-cell"
import { updateTask, type TaskListItemResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { getTaskResources, addTaskResource } from "@/lib/api/task-resources"
import { changeTaskTag, createTag, deleteTag, getMyTags, renameTag, setTaskTags } from "@/lib/api/tags"

vi.mock("@/lib/api", async original => ({ ...await original<typeof import("@/lib/api")>(), updateTask: vi.fn() }))
vi.mock("@/lib/api/task-resources", () => ({ getTaskResources: vi.fn(), addTaskResource: vi.fn(), removeTaskResource: vi.fn() }))
vi.mock("@/lib/api/tags", () => ({ changeTaskTag: vi.fn(), getMyTags: vi.fn(), createTag: vi.fn(), renameTag: vi.fn(), deleteTag: vi.fn(), setTaskTags: vi.fn(), getTaskTags: vi.fn() }))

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
    expect(screen.queryByRole("button", { name: "Pick from Files" })).not.toBeInTheDocument()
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
  it("BUG-S3-006: the Manager picker says where the notices go while there is no Manager", () => {
    render(<TaskPropertyCell column="manager" label="Manager" task={first} targets={[first]} members={[]} canEdit onReload={reload} />)
    fireEvent.click(screen.getByRole("button", { name: "Edit Manager" }))
    expect(screen.getByRole("button", { name: "About Manager" })).toHaveAccessibleDescription(
      "Notices go to whoever assigned the task, or else to the folder's Owners and Supervisors."
    )
  })

  describe("the tag library (BUG-S3-008)", () => {
    function openEditor(canEdit = true, targets: TaskListItemResponse[] = [first]) {
      render(<TaskPropertyCell column="tags" label="Tags" task={first} targets={targets} members={[]} canEdit={canEdit} onReload={reload} />)
      fireEvent.click(screen.getByRole("button", { name: `${canEdit ? "Edit" : "View"} Tags` }))
    }

    it("opens the editor from 'Edit tags' with this task's ticks, and saves them", async () => {
      vi.mocked(setTaskTags).mockResolvedValue({ data: [{ id: "shared", name: "Shared" }] } as never)
      openEditor()
      fireEvent.click(await screen.findByRole("button", { name: "Edit tags" }))
      const dialog = await screen.findByRole("dialog")
      expect(await within(dialog).findByRole("checkbox", { name: /Shared/ })).toBeChecked()
      expect(within(dialog).getByRole("textbox", { name: "New tag name" })).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole("button", { name: "Save" }))
      await waitFor(() => expect(setTaskTags).toHaveBeenCalledWith("a", ["shared"]))
      await waitFor(() => expect(reload).toHaveBeenCalled())
    })

    it("creates, renames and deletes a tag of the person's own library, and the list reads again", async () => {
      vi.mocked(createTag).mockResolvedValue({ data: { id: "new", name: "GPT-QA-Tag-1" } } as never)
      vi.mocked(renameTag).mockResolvedValue({ data: { id: "shared", name: "GPT-QA-Tag-1b" } } as never)
      vi.mocked(deleteTag).mockResolvedValue({ data: null } as never)
      openEditor()
      fireEvent.click(await screen.findByRole("button", { name: "Edit tags" }))
      const dialog = await screen.findByRole("dialog")
      await within(dialog).findByRole("checkbox", { name: /Shared/ })

      fireEvent.change(within(dialog).getByRole("textbox", { name: "New tag name" }), { target: { value: "GPT-QA-Tag-1" } })
      fireEvent.submit(within(dialog).getByRole("textbox", { name: "New tag name" }).closest("form")!)
      await waitFor(() => expect(createTag).toHaveBeenCalledWith("ws", "GPT-QA-Tag-1"))

      fireEvent.click(within(dialog).getByRole("button", { name: "Rename Shared" }))
      const rename = within(dialog).getByRole("textbox", { name: "Tag name" })
      fireEvent.change(rename, { target: { value: "GPT-QA-Tag-1b" } })
      fireEvent.click(within(dialog).getByRole("button", { name: "Save name" }))
      await waitFor(() => expect(renameTag).toHaveBeenCalledWith("ws", "shared", "GPT-QA-Tag-1b"))
      await waitFor(() => expect(reload).toHaveBeenCalled())

      fireEvent.click(await within(dialog).findByRole("button", { name: "Delete GPT-QA-Tag-1b" }))
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }))
      await waitFor(() => expect(deleteTag).toHaveBeenCalledWith("ws", "shared"))
    })

    it("offers no 'Edit tags' to someone who can only read, or when several tasks are selected", async () => {
      openEditor(false)
      expect(screen.queryByRole("button", { name: "Edit tags" })).not.toBeInTheDocument()
    })

    it("does not offer the editor for a group of tasks: it works on one task's tags", async () => {
      openEditor(true, [first, second])
      await screen.findByRole("button", { name: "Shared (1/2)" })
      expect(screen.queryByRole("button", { name: "Edit tags" })).not.toBeInTheDocument()
    })
  })

  it("D13: a removed Manager keeps their name with the marker, in the cell and the picker, and is never offered", async () => {
    const owner = { userId: "minh", displayName: "Minh", username: "minh", role: "OWNER", avatarUrl: null } as WorkspaceMemberRow
    const stale = { userId: "lan", displayName: "Lan", username: "lan", role: "ADMIN", avatarUrl: null } as WorkspaceMemberRow
    const task = { ...first, managerId: "lan", managerRemoved: true, managerRemovedFrom: "AGENCY", managerRemovedName: "Lan" } as TaskListItemResponse
    render(<TaskPropertyCell column="manager" label="Manager" task={task} targets={[task]} members={[owner, stale]} canEdit onReload={reload} />)
    const cell = screen.getByRole("button", { name: "Edit Manager" })
    expect(cell).toHaveTextContent("Lan")
    expect(cell).toHaveTextContent("Removed from the agency")
    expect(cell).not.toHaveTextContent("—")
    fireEvent.click(cell)
    const picker = screen.getByRole("combobox")
    expect(picker).toHaveTextContent("Lan")
    expect(picker).not.toHaveTextContent("No manager")
    fireEvent.click(picker)
    const list = await screen.findByRole("listbox")
    expect(within(list).queryByRole("option", { name: /Lan/ })).not.toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /Minh/ })).toBeInTheDocument()
  })
  it("D13: without the server's field, a Manager missing from the roster reads as before", () => {
    const task = { ...first, managerId: "lan" } as TaskListItemResponse
    render(<TaskPropertyCell column="manager" label="Manager" task={task} targets={[task]} members={[]} canEdit={false} onReload={reload} />)
    const cell = screen.getByRole("button", { name: "View Manager" })
    expect(cell).toHaveTextContent("—")
    expect(cell).not.toHaveTextContent(/Removed from|No longer in/)
  })
  it("lets a reader inspect notes without an editable surface or save button", () => {
    setup("notes", "Notes", false)
    expect(document.querySelector('[contenteditable="true"]')).toBeNull()
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument()
    expect(updateTask).not.toHaveBeenCalled()
  })
})
