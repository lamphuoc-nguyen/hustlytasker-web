import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { TaskColumnsResponse, TaskResponse } from "@/lib/api"
import { getTask, getTaskColumns, setTaskColumnValue, startTask } from "@/lib/api/tasks"
import { getTaskTags } from "@/lib/api/tags"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { Sheet } from "@/components/ui/sheet"
import { TaskDetailsPanel, toListItem, type TaskDetailsPanelProps } from "./task-details-panel"
import { TASK_VIEW_SHOWN_FIELDS } from "./task-details-fields"

vi.mock("@/lib/api/tasks", async (load) => ({
  ...(await load<typeof import("@/lib/api/tasks")>()),
  getTask: vi.fn(),
  getTaskColumns: vi.fn(),
  setTaskColumnValue: vi.fn(),
  startTask: vi.fn(),
}))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))
vi.mock("@/lib/api/tags", () => ({
  getTaskTags: vi.fn(),
  getMyTags: vi.fn(async () => ({ data: [] })),
  changeTaskTag: vi.fn(),
}))

// The board's project tree: brand Acme (10) › project Launch (11), with the sub project "Cutdowns".
const tree = vi.hoisted(() => ({
  byId: new Map([
    [10, { id: 10, name: "Acme", parentId: null, brandFolderId: null, children: [], raw: {} }],
    [11, { id: 11, name: "Launch", parentId: 10, brandFolderId: null, children: [], raw: {} }],
  ]),
  foldersByClient: new Map([[11, [{ id: "f1", name: "Cutdowns", clientId: 11 }]]]),
  loading: false,
}))
vi.mock("@/lib/hooks/use-client-tree", async (load) => ({
  ...(await load<typeof import("@/lib/hooks/use-client-tree")>()),
  useClientTree: () => tree,
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaces: [{ id: "ws", name: "October" }] }),
}))

const ok = <T,>(data: T) => ({ data, code: 200, message: "OK" })

const baseTask = {
  id: "task-1", workspaceId: "ws", clientId: 11, projectFolderId: "f1", title: "Launch teaser", kind: "MEDIA",
  status: "Đang thực hiện", type: "Reel", version: 3, deadline: null, assigneeId: "editor-1", managerId: "owner-1",
  payrollPeriodId: "p1", propertySet: null, isArchived: false, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-02T00:00:00Z",
  resourceItems: [
    { id: "r1", taskId: "task-1", slot: "RAW_FOOTAGE", kind: "URL", url: "https://drive.example/raw", label: "Raw drive", sortOrder: 0, available: true },
  ],
  fileLink: "https://drive.example/delivery",
  notesEn: "<p>Keep it under 30s</p>", notesVi: null,
  // What the server sends a money reader. The panel must not print any of it.
  clientPrice: 1234, jobPriceUSD: 1234, clientCurrency: "USD", exchangeRate: 25000, wageVND: 5000000,
  editorAmount: 5000000, editorCurrency: "VND", profitVND: 0,
} as unknown as TaskResponse

const projectColumns: TaskColumnsResponse = {
  columns: [{ id: "c1", clientId: 11, name: "Hook", type: "TEXT", options: [], sortOrder: 0 }],
  values: [{ columnId: "c1", taskId: "task-1", value: "Open on the product" }, { columnId: "c1", taskId: "other", value: "Not ours" }],
}
const brandColumns: TaskColumnsResponse = {
  columns: [{ id: "c2", clientId: 10, name: "Approved", type: "CHECKBOX", options: [], sortOrder: 0 }],
  values: [{ columnId: "c2", taskId: "task-1", value: "false" }],
}

function serve(task: TaskResponse = baseTask) {
  vi.mocked(getTask).mockResolvedValue(ok(task))
  vi.mocked(getTaskTags).mockResolvedValue(ok([]))
  vi.mocked(getTaskColumns).mockImplementation(async (_ws, clientId) => ok(clientId === 11 ? projectColumns : clientId === 10 ? brandColumns : { columns: [], values: [] }))
}

function renderPanel(props: Partial<TaskDetailsPanelProps> = {}, onOpenChange?: (open: boolean) => void) {
  const context = { canManage: false, canViewMoney: true, members: [], currentUserId: "editor-1", ...props.context }
  return render(
    <Sheet open onOpenChange={onOpenChange}>
      <TaskDetailsPanel taskId="task-1" workspaceId="ws" title="Launch teaser" {...props} context={context} />
    </Sheet>,
  )
}

const panel = () => screen.getByRole("dialog")

beforeEach(() => {
  tree.loading = false
  vi.mocked(getTask).mockReset()
  vi.mocked(getTaskTags).mockReset()
  vi.mocked(getTaskColumns).mockReset()
  vi.mocked(setTaskColumnValue).mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe("TaskDetailsPanel", () => {
  it("loads the task fresh and lists only valued fields that aren't D10 columns", async () => {
    serve()
    renderPanel()
    expect(screen.getByRole("status")).toHaveTextContent("Loading details…")
    await screen.findByRole("heading", { name: "Properties" })

    expect(getTask).toHaveBeenCalledWith("task-1")
    // Project columns and the brand's (they apply to every project under it), as the list reads them.
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 11)
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 10)

    const dialog = panel()
    expect(within(dialog).getByRole("heading", { name: "Launch teaser" })).toBeInTheDocument()
    expect(dialog).toHaveAccessibleDescription("October · Acme › Launch")
    expect(within(dialog).getByText("Task type")).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "View Task type" })).toHaveTextContent("Reel")
    expect(within(dialog).getByText("Sub project")).toBeInTheDocument()
    expect(within(dialog).getByText("Cutdowns")).toBeInTheDocument()
    expect(within(dialog).getByRole("region", { name: "Raw footage" })).toHaveTextContent("Raw drive")
    expect(within(dialog).getByRole("link", { name: "Raw drive" })).toHaveAttribute("href", "https://drive.example/raw")
    expect(within(dialog).getByRole("link", { name: "Open Delivery folder" })).toHaveAttribute("href", "https://drive.example/delivery")
    // Notes show in full, formatted — not as a one-line "View Notes" summary; a reader gets no Edit button.
    expect(within(dialog).getByText("Keep it under 30s")).toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: "View Notes" })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole("button", { name: "Edit Notes" })).not.toBeInTheDocument()
    expect(within(dialog).getByText("Hook")).toBeInTheDocument()
    expect(within(dialog).getByText("Open on the product")).toBeInTheDocument()

    // Empty fields and D10 columns stay out: no tags, no B-rolls, an unticked checkbox, no assignee/deadline/pricing.
    for (const label of ["Tags", "B-rolls", "Approved", "Assignees", "Assignee", "Deadline", "Pricing", "Period", "Manager", "Status", "Not ours"]) {
      expect(within(dialog).queryByText(label)).not.toBeInTheDocument()
    }
  })

  it("never shows money, even what the server sent this viewer", async () => {
    serve()
    renderPanel({ context: { canManage: true, canViewMoney: true, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(panel().textContent).not.toMatch(/1,?234|5[.,]?000[.,]?000|25,?000/)
  })

  it("shows nothing in place of money the server masked (no Pricing row, no zeros)", async () => {
    serve({ ...baseTask, clientPrice: null, jobPriceUSD: null, wageVND: null, editorAmount: null, profitVND: null } as unknown as TaskResponse)
    renderPanel({ context: { canManage: false, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.queryByText("Pricing")).not.toBeInTheDocument()
    expect(panel().textContent).not.toMatch(/\$|₫|USD|VND/)
  })

  it("leaves out what the opener already shows (the task header passes its own fields)", async () => {
    serve()
    renderPanel({ shownElsewhere: [...TASK_VIEW_SHOWN_FIELDS, "custom:c1"], variant: "header" })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.queryByText("Keep it under 30s")).not.toBeInTheDocument()
    expect(screen.queryByText("Hook")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "View Task type" })).toBeInTheDocument()
  })

  it("lets a reader only read: no editors, no empty fields", async () => {
    serve()
    renderPanel({ context: { canManage: false, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument()
    expect(screen.queryByRole("textbox", { name: "Raw footage text or link" })).not.toBeInTheDocument()
    expect(screen.queryByText(/Empty fields/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Open on the product" })).toBeDisabled()
  })

  it("lets a board manager edit with the list's editors, and offers the empty fields", async () => {
    serve()
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.getByRole("button", { name: "Edit Task type" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Edit Delivery folder" })).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Raw footage text or link" })).toBeInTheDocument()
    // Tags, B-rolls, Collect files, Submission folder, References, and the brand's Approved checkbox.
    const summary = screen.getByText("Empty fields (6)")
    const disclosure = summary.closest("details")!
    expect(disclosure).not.toHaveAttribute("open")
    expect(within(disclosure).getByRole("button", { name: "Edit Tags" })).toBeInTheDocument()
    expect(within(disclosure).getByRole("checkbox", { name: "Approved" })).toBeInTheDocument()
  })

  it("saves a custom field with the list's call, then re-reads, tells the lists and hands the task back", async () => {
    serve()
    const changed = vi.fn()
    window.addEventListener(TASKS_CHANGED_EVENT, changed)
    const onTaskSaved = vi.fn()
    vi.mocked(setTaskColumnValue).mockResolvedValue(ok(null))
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] }, onTaskSaved })
    await screen.findByRole("heading", { name: "Properties" })

    const fresh = { ...baseTask, version: 4 } as TaskResponse
    vi.mocked(getTask).mockResolvedValue(ok(fresh))
    fireEvent.click(screen.getByRole("button", { name: "Open on the product" }))
    const input = screen.getByRole("textbox", { name: "Hook" })
    fireEvent.change(input, { target: { value: "Start on the logo" } })
    fireEvent.keyDown(input, { key: "Enter" })

    await waitFor(() => expect(onTaskSaved).toHaveBeenCalledWith(fresh))
    expect(setTaskColumnValue).toHaveBeenCalledWith("task-1", "c1", "Start on the logo")
    expect(getTask).toHaveBeenCalledTimes(2)
    expect(changed).toHaveBeenCalled()
    window.removeEventListener(TASKS_CHANGED_EVENT, changed)
  })

  it("keeps the fields when the re-read after a save fails, says so, and Retry re-reads", async () => {
    serve()
    const onTaskSaved = vi.fn()
    vi.mocked(setTaskColumnValue).mockResolvedValue(ok(null))
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] }, onTaskSaved })
    await screen.findByRole("heading", { name: "Properties" })

    vi.mocked(getTask).mockRejectedValueOnce(new Error("offline"))
    fireEvent.click(screen.getByRole("button", { name: "Open on the product" }))
    const input = screen.getByRole("textbox", { name: "Hook" })
    fireEvent.change(input, { target: { value: "Start on the logo" } })
    fireEvent.keyDown(input, { key: "Enter" })

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't refresh the details.")
    expect(setTaskColumnValue).toHaveBeenCalledWith("task-1", "c1", "Start on the logo")
    // The saved panel stays: no skeleton, no load error, the fields are still there.
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Properties" })).toBeInTheDocument()
    expect(onTaskSaved).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    await waitFor(() => expect(onTaskSaved).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(getTask).toHaveBeenCalledTimes(3)
  })

  it("Escape in a custom field's text box cancels that edit, not the panel", async () => {
    serve()
    const onOpenChange = vi.fn()
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] } }, onOpenChange)
    await screen.findByRole("heading", { name: "Properties" })
    fireEvent.click(screen.getByRole("button", { name: "Open on the product" }))
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Hook" }), { key: "Escape" })
    expect(screen.queryByRole("textbox", { name: "Hook" })).not.toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(setTaskColumnValue).not.toHaveBeenCalled()
    // Outside a text box, Escape still closes the panel.
    fireEvent.keyDown(panel(), { key: "Escape" })
    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })

  it("shows an error with Retry, and Retry loads again", async () => {
    serve()
    vi.mocked(getTask).mockRejectedValueOnce(new Error("offline"))
    renderPanel()
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the details.")
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(screen.getByRole("status")).toHaveTextContent("Loading details…")
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("says so when there is nothing else to show, and still offers managers the empty fields", async () => {
    const bare = { ...baseTask, type: "", resourceItems: [], fileLink: null, notesEn: null, projectFolderId: null } as unknown as TaskResponse
    serve(bare)
    vi.mocked(getTaskColumns).mockResolvedValue(ok({ columns: [], values: [] }))
    const { unmount } = renderPanel()
    expect(await screen.findByText("No other details.")).toBeInTheDocument()
    expect(screen.queryByText(/Empty fields/)).not.toBeInTheDocument()
    unmount()

    renderPanel({ context: { canManage: true, canViewMoney: true, members: [] } })
    expect(await screen.findByText("No other details.")).toBeInTheDocument()
    expect(screen.getByText(/^Empty fields \(\d+\)$/)).toBeInTheDocument()
  })

  it("uses the opener's place (a Global View row from another board)", async () => {
    serve({ ...baseTask, clientId: 77 } as TaskResponse)
    renderPanel({ place: { board: "September", brand: { id: 70, name: "Globex" }, project: { id: 77, name: "Spring" }, subfolder: null } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 77)
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 70)
    expect(panel()).toHaveAccessibleDescription("September · Globex › Spring")
    expect(screen.queryByText("Sub project")).not.toBeInTheDocument()
  })

  it("waits for the project tree before reading, so the brand's custom columns aren't missed", async () => {
    serve()
    tree.loading = true
    // A fresh element each time, so React renders again and the panel reads the tree's new state.
    const element = () => (
      <Sheet open>
        <TaskDetailsPanel taskId="task-1" workspaceId="ws" title="Launch teaser" context={{ canManage: false, canViewMoney: false, members: [] }} />
      </Sheet>
    )
    const { rerender } = render(element())
    expect(screen.getByRole("status")).toHaveTextContent("Loading details…")
    expect(getTask).not.toHaveBeenCalled()

    tree.loading = false
    rerender(element())
    await screen.findByRole("heading", { name: "Properties" })
    expect(getTask).toHaveBeenCalledTimes(1)
    // The brand (10) is known only from the tree: its columns are read along with the project's (11).
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 11)
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 10)
  })

  it("doesn't wait for the tree when the opener says where the task is", async () => {
    serve({ ...baseTask, clientId: 77 } as TaskResponse)
    tree.loading = true
    renderPanel({ place: { board: "September", brand: { id: 70, name: "Globex" }, project: { id: 77, name: "Spring" }, subfolder: null } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(getTaskColumns).toHaveBeenCalledWith("ws", 70)
  })

  it("explains itself behind one (?) on the title", async () => {
    serve()
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.getByRole("button", { name: "About Details" })).toHaveAccessibleDescription(
      "Details hold the fields that aren't in the list's columns. Only fields with a value are listed. Empty fields lists the ones you can fill here.",
    )
  })

  it("doesn't name Empty fields in the (?) when there is no such list", async () => {
    // Nothing optional belongs to this task, and Delivery folder and Notes have values: a manager has nothing to fill.
    serve({ ...baseTask, propertySet: [] } as unknown as TaskResponse)
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })
    expect(screen.queryByText(/Empty fields/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About Details" })).toHaveAccessibleDescription(
      "Details hold the fields that aren't in the list's columns. Only fields with a value are listed.",
    )
  })
})

describe("toListItem — the row shape the panel's editors get", () => {
  it("D13: carries the removed-member marker with the people, and nothing from a server before it", () => {
    const removed = {
      ...baseTask,
      assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Lan",
      managerRemoved: true, managerRemovedFrom: "FOLDER", managerRemovedName: "Mia",
    } as TaskResponse
    expect(toListItem(removed, [])).toMatchObject({
      assigneeId: "editor-1", managerId: "owner-1",
      assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Lan",
      managerRemoved: true, managerRemovedFrom: "FOLDER", managerRemovedName: "Mia",
    })
    const old = toListItem(baseTask, [])
    expect(old.assigneeRemoved).toBeUndefined()
    expect(old.managerRemoved).toBeUndefined()
    // Money still never travels into the editors.
    expect(old).toMatchObject({ clientPrice: null, jobPriceUSD: null, wageVND: null, editorAmount: null })
  })
  it("shows formatted notes in full — lines, bold and a link that opens in a new tab — with Edit for a manager", async () => {
    const notesEn =
      '<div>Hook in the <b>first 3s</b></div><div>Use the brand font</div>' +
      '<div>Music: <a href="https://music.example/track?id=1&amp;v=2">this track</a></div>' +
      '<ul><li>Cut A</li><li>Cut B</li></ul><div style="text-align: center; color: red">Centered</div>'
    serve({ ...baseTask, notesEn } as unknown as TaskResponse)
    renderPanel({ context: { canManage: true, canViewMoney: false, members: [] } })
    await screen.findByRole("heading", { name: "Properties" })

    const dialog = panel()
    const link = within(dialog).getByRole("link", { name: "this track" })
    expect(link).toHaveAttribute("href", "https://music.example/track?id=1&v=2")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
    expect(within(dialog).getByText("first 3s").tagName).toBe("B")
    // Each line stays its own block, not one flattened line.
    expect(within(dialog).getByText("Use the brand font").tagName).toBe("DIV")
    expect(within(dialog).getByText("Cut A").closest("ul")).toHaveTextContent("Cut ACut B")
    expect(within(dialog).getByText("Centered")).toHaveAttribute("style", "text-align: center;")

    fireEvent.click(within(dialog).getByRole("button", { name: "Edit Notes" }))
    expect(await screen.findByRole("button", { name: "Save" })).toBeInTheDocument()
  })

  it("start gate: a locked task (a list row's Details) shows Start, not its properties, and reads nothing else", async () => {
    const locked = {
      ...baseTask, status: "Nhận task", type: null, resourceItems: [], fileLink: null, notesEn: null, propertySet: null,
      contentLocked: true,
    } as unknown as TaskResponse
    serve(locked)
    renderPanel()

    const gate = await screen.findByRole("region", { name: "Start task" })
    const dialog = panel()
    expect(within(gate).getByText("Acme › Launch")).toBeInTheDocument()
    expect(within(dialog).queryByRole("heading", { name: "Properties" })).not.toBeInTheDocument()
    expect(within(dialog).queryByText("Task type")).not.toBeInTheDocument()
    expect(getTaskTags).not.toHaveBeenCalled()
    expect(getTaskColumns).not.toHaveBeenCalled()
  })

  it("start gate: Start opens the properties after reading the task again", async () => {
    const locked = { ...baseTask, status: "Nhận task", contentLocked: true } as unknown as TaskResponse
    serve(locked)
    const started = { ...baseTask, contentLocked: false, version: 4 } as unknown as TaskResponse
    vi.mocked(startTask).mockResolvedValue(ok(started))
    const onTaskSaved = vi.fn()
    const listsChanged = vi.fn()
    window.addEventListener(TASKS_CHANGED_EVENT, listsChanged)
    renderPanel({ onTaskSaved })

    const gate = await screen.findByRole("region", { name: "Start task" })
    vi.mocked(getTask).mockResolvedValue(ok(started))
    fireEvent.click(within(gate).getByRole("button", { name: "Start" }))

    await screen.findByRole("heading", { name: "Properties" })
    expect(startTask).toHaveBeenCalledExactlyOnceWith("task-1", 3)
    expect(onTaskSaved).toHaveBeenCalledWith(started)
    expect(listsChanged).toHaveBeenCalled()
    expect(getTask).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole("region", { name: "Start task" })).not.toBeInTheDocument()
    window.removeEventListener(TASKS_CHANGED_EVENT, listsChanged)
  })
})
