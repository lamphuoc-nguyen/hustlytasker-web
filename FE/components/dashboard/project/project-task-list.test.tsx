import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import ProjectTaskList, {
  ALL_LIST_COLUMNS,
  GLOBAL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  type ProjectTaskListProps,
} from "@/components/dashboard/project/project-task-list"
import type { TaskListItemResponse } from "@/lib/api"
import { ApiError, updateTask, updateTaskPricing } from "@/lib/api"
import { saveTaskPricing } from "@/lib/task-pricing"
import { getTaskColumns } from "@/lib/api/tasks"

vi.mock("@/lib/api/tasks", async original => ({ ...await original<typeof import("@/lib/api/tasks")>(), getTaskColumns: vi.fn(async () => ({ data: { columns: [], values: [] } })) }))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  updateTaskPricing: vi.fn(),
  updateTask: vi.fn(),
  getExchangeRates: vi.fn(async () => ({ data: { live: false, rates: [{ code: "USD", vnd: 25000 }, { code: "VND", vnd: 1 }] } })),
}))

function task(id: string, status: string, title = id): TaskListItemResponse {
  return {
    id,
    title,
    status,
    type: "Short form",
    kind: "MEDIA",
    deadline: null,
    assigneeId: null,
    clientId: 10,
    projectFolderId: null,
    workspaceId: "ws-1",
    payrollPeriodId: null,
    payrollPeriodName: null,
    jobPriceUSD: null,
    profitVND: null,
  wageVND: null,
  clientCurrency: "USD",
  clientPrice: null,
  exchangeRate: null,
  editorCurrency: "VND",
  editorAmount: null,
    isArchived: false,
    version: 1,
    rawFootageUrl: null,
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-01T00:00:00Z",
  }
}

const WAITING = "Đang đợi giao"
const IN_PROGRESS = "Đang thực hiện"

function props(overrides: Partial<ProjectTaskListProps> = {}): ProjectTaskListProps {
  return {
    tasks: [task("t1", WAITING), task("t2", IN_PROGRESS), task("t3", IN_PROGRESS)],
    members: [],
    currentUserId: null,
    unreadComments: {},
    media: {},
    columns: ["assignee", "due", "status"],
    canManage: true,
    selected: new Set(),
    onSelectedChange: vi.fn(),
    onOpen: vi.fn(),
    onRename: vi.fn(async () => null),
    onSetStatus: vi.fn(),
    onSetAssignee: vi.fn(),
    onCancel: vi.fn(),
    onSetRawFootage: vi.fn(async () => null),
    onPickRawFiles: vi.fn(),
    workspaceId: "ws-1",
    layoutKey: "test-columns",
    customColumns: [],
    customValues: new Map(),
    onSetColumnValue: vi.fn(async () => null),
    onReloadTasks: vi.fn(),
    onRenameColumn: vi.fn(),
    onDeleteColumn: vi.fn(),
    ...overrides,
  }
}

/**
 * The stage's own block: its heading bar plus, when it has rows, its own column header. Found by its
 * collapse button rather than by its name — every row's status control spells the stage names too.
 */
function stage(title: string) {
  const section = toggleFor(title).closest("section")
  if (!section) throw new Error(`no section for ${title}`)
  return within(section)
}

const toggleFor = (title: string) => screen.getByLabelText(new RegExp(`^(Collapse|Expand) ${title}$`))

/** The grid — header or row — that `el` sits in. Its children are the cells, one per column track. */
const gridOf = (el: HTMLElement) => el.closest("[style*='grid-template-columns']") as HTMLElement

beforeEach(() => {
  vi.mocked(getTaskColumns).mockReset().mockResolvedValue({ data: { columns: [], values: [] } } as never)
  vi.mocked(updateTask).mockReset().mockResolvedValue({ data: {} } as never)
  vi.mocked(updateTaskPricing).mockReset().mockResolvedValue({ code: 200, message: "OK", data: {} as never })
  localStorage.clear()
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => true)
})

describe("Pricing changes from a selected row", () => {
  const a = { ...task("a", WAITING, "First task"), clientPrice: 25, editorAmount: 250000, version: 3 }
  const b = { ...task("b", IN_PROGRESS, "Second task"), clientPrice: 80, clientCurrency: "EUR", editorAmount: 20, editorCurrency: "USD", version: 7 }
  const c = { ...task("c", IN_PROGRESS, "Unselected task"), clientPrice: 100, editorAmount: 500000, version: 9 }

  function setup(selected = new Set(["a", "b"]), tasks = [a, b, c]) {
    const reload = vi.fn(async () => {})
    render(<ProjectTaskList {...props({ tasks, selected, columns: ["pricing"],
      onSetPricing: (targets, pricing, fields) => saveTaskPricing(targets, pricing, fields, reload),
    })} />)
    return { reload }
  }

  const edit = (title: string) => fireEvent.click(within(gridOf(screen.getByText(title))).getByLabelText("Edit pricing"))

  async function chooseCurrency(side: string, code: string) {
    fireEvent.click(screen.getByRole("combobox", { name: `${side} currency` }))
    const option = await screen.findByRole("option", { name: new RegExp(code) })
    fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 })
    fireEvent.click(option, { detail: 1 })
  }

  it("changes only currency across editable folders and excludes a selected reader row", async () => {
    const reload = vi.fn()
    render(<ProjectTaskList {...props({ tasks: [a, { ...b, workspaceId: "september" }, { ...c, workspaceId: "read-only" }],
      selected: new Set(["a", "b", "c"]), columns: ["pricing"],
      taskContextOf: t => ({ canManage: t.id !== "c", canViewMoney: true, members: [], moveActor: { isAdmin: t.id !== "c", userId: null, editorsLocked: false } }),
      onSetPricing: (targets, pricing, fields) => saveTaskPricing(targets, pricing, fields, reload),
    })} />)
    edit("First task")
    await chooseCurrency("Editor", "EUR")
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a", { editorCurrency: "EUR", version: 3 }],
      ["b", { editorCurrency: "EUR", version: 7 }],
    ])
  })

  it("saves the client price to both selected tasks, across stages, preserving each editor's currency/pay and version", async () => {
    const { reload } = setup()
    edit("First task")
    expect(screen.getByRole("button", { name: "Save 2 tasks" })).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Client", { exact: true }), { target: { value: "55" } })
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a", { clientPrice: 55, version: 3 }],
      ["b", { clientPrice: 55, version: 7 }],
    ])
  })

  it("changes editor pay on both selected tasks without copying the first task's client quote", async () => {
    const { reload } = setup()
    edit("First task")
    fireEvent.change(screen.getByLabelText("Editor", { exact: true }), { target: { value: "300000" } })
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a", { editorAmount: 300000, version: 3 }],
      ["b", { editorAmount: 300000, version: 7 }],
    ])
  })

  it("has no apply checkboxes and keeps the payout preview in bulk mode", () => {
    setup()
    edit("First task")
    expect(screen.queryByText("Apply to all")).not.toBeInTheDocument()
    expect(screen.getByText("Editor payout")).toBeInTheDocument()
    expect(screen.getByText("Profit")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Save 2 tasks" })).toBeDisabled()
  })

  it.each(["Client", "Editor"])("changes only the %s currency on selected tasks", async side => {
    const { reload } = setup()
    edit("First task")
    await chooseCurrency(side, "EUR")
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    const key = side === "Client" ? "clientCurrency" : "editorCurrency"
    const expected = side === "Client" ? [["a", { [key]: "EUR", version: 3 }]] : [["a", { [key]: "EUR", version: 3 }], ["b", { [key]: "EUR", version: 7 }]]
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual(expected)
  })

  it("preserves cents when changing currency through VND and back, without marking the amount as edited", async () => {
    const { reload } = setup(new Set(["a", "b"]), [{ ...a, clientPrice: 12.5 }, b, c])
    edit("First task")
    await chooseCurrency("Client", "VND")
    expect(screen.getByLabelText("Client", { exact: true })).toHaveValue("12,5")
    await chooseCurrency("Client", "USD")
    expect(screen.getByLabelText("Client", { exact: true })).toHaveValue("12.5")
    expect(screen.getByRole("button", { name: "Save 2 tasks" })).toBeDisabled()
    await chooseCurrency("Client", "VND")
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(vi.mocked(updateTaskPricing).mock.calls).toEqual([
      ["a", { clientCurrency: "VND", version: 3 }],
      ["b", { clientCurrency: "VND", version: 7 }],
    ])
  })

  it("edits an unselected row alone even when two other tasks are selected", async () => {
    const { reload } = setup()
    edit("Unselected task")
    expect(screen.queryByRole("button", { name: "Save 2 tasks" })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Client", { exact: true }), { target: { value: "90" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(updateTaskPricing).toHaveBeenCalledTimes(1)
    expect(updateTaskPricing).toHaveBeenCalledWith("c", expect.objectContaining({ clientPrice: 90, version: 9 }))
  })

  it("does not include selected IDs outside the visible list", async () => {
    const { reload } = setup(new Set(["a", "b", "hidden"]), [a, c])
    edit("First task")
    fireEvent.change(screen.getByLabelText("Client", { exact: true }), { target: { value: "65" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(updateTaskPricing).toHaveBeenCalledTimes(1)
    expect(updateTaskPricing).toHaveBeenCalledWith("a", expect.objectContaining({ clientPrice: 65 }))
  })

  it("reports partial failure, refreshes, and keeps the form open when payroll blocks the other task", async () => {
    const { reload } = setup()
    vi.mocked(updateTaskPricing).mockRejectedValueOnce(new ApiError(409, "locked", 1197))
    edit("First task")
    fireEvent.change(screen.getByLabelText("Client", { exact: true }), { target: { value: "55" } })
    fireEvent.click(screen.getByRole("button", { name: "Save 2 tasks" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Saved pricing for 1 of 2 tasks. 1 failed. First task:")
    expect(screen.getByRole("alert")).toHaveTextContent("locked or closed")
    expect(updateTaskPricing).toHaveBeenCalledTimes(2)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button", { name: "Save 2 tasks" })).toBeEnabled()
  })
})

describe("ProjectTaskList", () => {
  it("writes notes only to selected rows that remain manageable in their own folder", async () => {
    render(<ProjectTaskList {...props({ tasks: [task("editable", WAITING), { ...task("reader", WAITING), workspaceId: "other" }],
      columns: ["notes"], selected: new Set(["editable", "reader"]),
      taskContextOf: t => ({ canManage: t.id === "editable", members: [], moveActor: { isAdmin: t.id === "editable", userId: null, editorsLocked: false } }),
    })} />)
    fireEvent.click(within(gridOf(screen.getByText("editable"))).getByRole("button", { name: "Edit Notes" }))
    const editor = document.querySelector('[contenteditable="true"]') as HTMLElement
    editor.innerHTML = "<p>Updated instruction</p>"
    fireEvent.input(editor)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(updateTask).toHaveBeenCalledTimes(1))
    expect(updateTask).toHaveBeenCalledWith("editable", { notesEn: "<p>Updated instruction</p>", notesVi: "", version: 1 })
  })

  it("keeps same-client custom columns and writes in their source folder", async () => {
    vi.mocked(getTaskColumns).mockImplementation(async (workspaceId, clientId) => ({ data: {
      columns: clientId === 10 ? [{ id: workspaceId, clientId, name: `${workspaceId} flag`, type: "CHECKBOX", options: [], sortOrder: 0 }] : [], values: [],
    } }) as never)
    const onSetColumnValue = vi.fn(async () => null)
    const tasks = [task("first", WAITING), { ...task("second", WAITING), workspaceId: "september" }]
    render(<ProjectTaskList {...props({ tasks, workspaceId: null, selected: new Set(["first", "second"]), onSetColumnValue,
      placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: { id: 10, name: "Project" }, subfolder: null }),
    })} />)
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "ws-1 flag" })).toBeInTheDocument())
    const first = within(gridOf(screen.getByText("first")))
    const second = within(gridOf(screen.getByText("second")))
    expect(first.queryByRole("checkbox", { name: "september flag" })).not.toBeInTheDocument()
    expect(second.queryByRole("checkbox", { name: "ws-1 flag" })).not.toBeInTheDocument()
    fireEvent.click(first.getByRole("checkbox", { name: "ws-1 flag" }))
    await waitFor(() => expect(onSetColumnValue).toHaveBeenCalledTimes(1))
    expect(onSetColumnValue).toHaveBeenCalledWith(tasks[0], expect.objectContaining({ id: "ws-1" }), "true")
  })

  it("keeps reader rows unselectable and removes their prices in a mixed-permission Global View", () => {
    const onSelectedChange = vi.fn()
    const tasks = [task("admin", WAITING), { ...task("reader", IN_PROGRESS), workspaceId: "other-folder", clientPrice: 123456 }]
    render(<ProjectTaskList {...props({ tasks, columns: ["pricing", "sourceFolder"], onSelectedChange,
      folderNameOf: t => t.workspaceId === "ws-1" ? "October" : "September",
      taskContextOf: t => ({ canManage: t.id === "admin", canViewMoney: t.id === "admin", members: [], moveActor: { isAdmin: t.id === "admin", userId: null, editorsLocked: false } }),
    })} />)
    expect(screen.getByRole("checkbox", { name: "Select reader" })).toHaveAttribute("aria-disabled", "true")
    expect(screen.queryByRole("button", { name: "Rename reader" })).not.toBeInTheDocument()
    expect(within(gridOf(screen.getByText("reader"))).queryByLabelText("Edit pricing")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "September" })).toHaveAttribute("href", "/dashboard/folders/other-folder")
    fireEvent.click(screen.getByRole("checkbox", { name: /^Select all tasks$/ }))
    expect(onSelectedChange).toHaveBeenCalledWith(new Set(["admin"]))
  })

  it.each([false, true])("shows server-returned own pay without VIEW_MONEY while keeping pricing read-only (manager=%s)", (canManage) => {
    const tasks = [
      { ...task("Own cut", WAITING), assigneeId: "me", clientPrice: 123456, jobPriceUSD: 123456, exchangeRate: 25000, editorAmount: 250000, wageVND: 250000 },
      { ...task("Other cut", WAITING), assigneeId: "someone-else", editorAmount: 450000, wageVND: 450000 },
    ]
    render(<ProjectTaskList {...props({ tasks, currentUserId: "me", columns: ["pricing"], onSetPricing: vi.fn(async () => null),
      taskContextOf: () => ({ canManage, canViewMoney: false, members: [], moveActor: { isAdmin: canManage, userId: "me", editorsLocked: false } }),
    })} />)
    const own = gridOf(screen.getByText("Own cut"))
    expect(own).toHaveTextContent("250.000 ₫")
    expect(own).not.toHaveTextContent("123,456")
    expect(within(own).queryByTitle("Editor's share of the client price")).not.toBeInTheDocument()
    expect(within(own).queryByLabelText("Edit pricing")).not.toBeInTheDocument()
    expect(gridOf(screen.getByText("Other cut"))).not.toHaveTextContent("450.000")
  })

  it("shows legacy own wageVND as dong without inventing a client price", () => {
    render(<ProjectTaskList {...props({
      tasks: [{ ...task("Legacy own cut", WAITING), assigneeId: "me", editorAmount: null, wageVND: 320000, editorCurrency: "USD" }],
      currentUserId: "me", columns: ["pricing"],
      taskContextOf: () => ({ canManage: false, canViewMoney: false, members: [], moveActor: { isAdmin: false, userId: "me", editorsLocked: false } }),
    })} />)
    expect(gridOf(screen.getByText("Legacy own cut"))).toHaveTextContent("320.000 ₫")
    expect(gridOf(screen.getByText("Legacy own cut"))).not.toHaveTextContent("$")
  })

  it("fetches a shared project's columns separately for each task's source folder", async () => {
    const tasks = [task("first", WAITING), { ...task("second", IN_PROGRESS), workspaceId: "other-folder" }]
    render(<ProjectTaskList {...props({ tasks, workspaceId: null,
      placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: { id: 10, name: "Project" }, subfolder: null }),
    })} />)
    await waitFor(() => expect(getTaskColumns).toHaveBeenCalledTimes(4))
    expect(getTaskColumns).toHaveBeenCalledWith("ws-1", 1)
    expect(getTaskColumns).toHaveBeenCalledWith("ws-1", 10)
    expect(getTaskColumns).toHaveBeenCalledWith("other-folder", 1)
    expect(getTaskColumns).toHaveBeenCalledWith("other-folder", 10)
  })

  it("puts every stage of the pipeline on the list, empty ones included", () => {
    render(<ProjectTaskList {...props()} />)
    for (const title of [
      "To Do",
      "In Progress",
      "In Revisions",
      "Supervisor Approval",
      "Client Approval",
      "Approved",
      "Posted",
    ]) {
      expect(toggleFor(title)).toBeInTheDocument()
    }
  })

  it("heads the whole list once, above every stage", () => {
    render(<ProjectTaskList {...props()} />)
    expect(screen.getAllByLabelText("Resize Task")).toHaveLength(1)
    // It sits outside the stages, not inside one of them.
    expect(stage("To Do").queryByLabelText("Resize Task")).not.toBeInTheDocument()
  })

  it("keeps an empty stage closed to its heading, and one with work open", () => {
    render(<ProjectTaskList {...props()} />)
    expect(toggleFor("Approved")).toHaveAttribute("aria-expanded", "false")
    expect(toggleFor("In Progress")).toHaveAttribute("aria-expanded", "true")
  })

  it("opens a task from its thumbnail, not from a click on the row", () => {
    const onOpen = vi.fn()
    render(<ProjectTaskList {...props({ onOpen })} />)
    fireEvent.click(gridOf(screen.getByText("t1")))
    expect(onOpen).not.toHaveBeenCalled()
    fireEvent.click(within(gridOf(screen.getByText("t1"))).getByLabelText("Open task"))
    expect(onOpen).toHaveBeenCalledWith("t1")
  })

  it("lays every stage's rows out on the header's own grid", () => {
    render(<ProjectTaskList {...props()} />)
    const templateOf = (el: HTMLElement) => gridOf(el).style.gridTemplateColumns
    const header = screen.getByLabelText("Resize Task")

    fireEvent.pointerDown(header, { clientX: 400, pointerId: 1 })
    fireEvent.pointerMove(header, { clientX: 460, pointerId: 1 })
    fireEvent.pointerUp(header, { pointerId: 1 })

    // Task ships 320 wide and the drag added 60; the rows in every stage move with the header, or
    // the values would sit under the wrong headings.
    expect(templateOf(header)).toContain("380px")
    for (const [title, row] of [
      ["To Do", "t1"],
      ["In Progress", "t2"],
    ]) {
      expect(templateOf(stage(title).getByText(row))).toBe(templateOf(header))
    }
  })

  it("gives every column exactly one cell, so a value sits under its own heading", () => {
    render(<ProjectTaskList {...props()} />)
    const header = gridOf(screen.getByLabelText("Resize Task"))
    const row = gridOf(screen.getByText("t1"))
    expect(row.children).toHaveLength(header.children.length)

    const statusAt = [...header.children].findIndex((c) => c.textContent?.trim() === "Status")
    expect(statusAt).toBeGreaterThan(-1)
    expect(row.children[statusAt].textContent).toContain("Waiting to assign")
  })

  /**
   * The spacer is slack, not a column. Rendering a value into it put a second status pill at the end
   * of every row, because the cell fell through to the status branch.
   */
  it("leaves the spacer's cell empty", () => {
    render(<ProjectTaskList {...props()} />)
    const row = gridOf(screen.getByText("t1"))
    expect(row.children[row.children.length - 1].textContent).toBe("")
  })

  it("collapses one stage without touching the others", () => {
    render(<ProjectTaskList {...props()} />)
    fireEvent.click(toggleFor("In Progress"))
    expect(stage("In Progress").queryByText("t2")).not.toBeInTheDocument()
    expect(stage("To Do").getByText("t1")).toBeInTheDocument()
  })

  it("selects a whole stage from its heading, and only that stage", () => {
    const onSelectedChange = vi.fn()
    render(<ProjectTaskList {...props({ onSelectedChange })} />)
    fireEvent.click(screen.getByLabelText("Select all tasks in In Progress"))
    expect(onSelectedChange).toHaveBeenCalledWith(new Set(["t2", "t3"]))
  })

  it("has nothing to select in an empty stage", () => {
    render(<ProjectTaskList {...props()} />)
    expect(screen.queryByLabelText("Select all tasks in Approved")).not.toBeInTheDocument()
  })

  it("keeps an empty To Do open with a drop zone and 'Create empty task'; later empty stages stay closed", () => {
    const onAddToGroup = vi.fn()
    const onDropFiles = vi.fn()
    render(<ProjectTaskList {...props({ tasks: [task("t2", IN_PROGRESS)], onAddToGroup, onDropFiles })} />)
    expect(toggleFor("To Do")).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(stage("To Do").getByText("Create empty task"))
    expect(onAddToGroup).toHaveBeenCalledWith("todo")
    expect(toggleFor("Approved")).toHaveAttribute("aria-expanded", "false")

    // A closed stage still takes a drop.
    const video = new File(["x"], "Intro cut.mp4", { type: "video/mp4" })
    fireEvent.drop(screen.getByRole("region", { name: "Approved" }), {
      dataTransfer: { files: [video], types: ["Files"] },
    })
    expect(onDropFiles).toHaveBeenCalledWith("approved", [video])
  })

  it("says so plainly when nothing matches, instead of showing seven empty stages", () => {
    render(<ProjectTaskList {...props({ tasks: [] })} />)
    expect(screen.getByText("No tasks match.")).toBeInTheDocument()
    expect(screen.queryByLabelText(/^(Collapse|Expand) Approved$/)).not.toBeInTheDocument()
  })
})

describe("ProjectTaskList — status automation v2 (spec §10)", () => {
  const ASSIGNED = "Nhận task"
  const OVERDUE = "Quá hạn"
  const SENT = "Đã gửi video (khách)"
  const mine = (id: string, status: string, extra: Partial<TaskListItemResponse> = {}) => ({
    ...task(id, status),
    assigneeId: "ed-1",
    ...extra,
  })
  const editor = { isAdmin: false, userId: "ed-1", editorsLocked: false }
  const statusCell = (title: string) => {
    const header = gridOf(screen.getByLabelText("Resize Task"))
    const statusAt = [...header.children].findIndex((c) => c.textContent?.trim() === "Status")
    return gridOf(screen.getByText(title)).children[statusAt] as HTMLElement
  }

  it("gives an editor a status menu on their own task only", () => {
    render(
      <ProjectTaskList
        {...props({
          canManage: false,
          moveActor: editor,
          tasks: [mine("mine", IN_PROGRESS), { ...task("theirs", IN_PROGRESS), assigneeId: "ed-2" }],
        })}
      />
    )
    expect(within(statusCell("mine")).getByRole("combobox")).toBeInTheDocument()
    expect(within(statusCell("theirs")).queryByRole("combobox")).not.toBeInTheDocument()
  })

  it("locks an editor's status menu while T4 is on, and says why", () => {
    render(
      <ProjectTaskList
        {...props({ canManage: false, moveActor: { ...editor, editorsLocked: true }, tasks: [mine("mine", IN_PROGRESS)] })}
      />
    )
    expect(within(statusCell("mine")).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(statusCell("mine")).getByText("In progress")).toHaveAttribute(
      "title",
      "Your agency locked status changes for editors. Use Start, Submit for review or Confirm fix done."
    )
  })

  it("leaves an editor's Overdue and with-the-client tasks to a manager", () => {
    render(
      <ProjectTaskList
        {...props({ canManage: false, moveActor: editor, tasks: [mine("late", OVERDUE), mine("sent", SENT)] })}
      />
    )
    expect(within(statusCell("late")).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(statusCell("sent")).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(statusCell("sent")).getByText("Sent to client")).toHaveAttribute(
      "title",
      "This task is with the client. A manager moves it from here."
    )
  })

  it("shows the server's overdue flag, not one worked out from the deadline", () => {
    render(
      <ProjectTaskList
        {...props({
          tasks: [
            mine("flagged", "Đã nộp video (nội bộ)", { overdue: true }),
            mine("past-due", ASSIGNED, { deadline: "2020-01-01T00:00:00", overdue: false }),
          ],
        })}
      />
    )
    expect(within(gridOf(screen.getByText("flagged"))).getByText("Overdue")).toBeInTheDocument()
    expect(within(gridOf(screen.getByText("past-due"))).queryByText("Overdue")).not.toBeInTheDocument()
  })

  it("never offers to create tasks with the client, and offers empty tasks only in To Do", () => {
    const onAddToGroup = vi.fn()
    const onDropFiles = vi.fn()
    render(<ProjectTaskList {...props({ tasks: [task("t2", IN_PROGRESS)], onAddToGroup, onDropFiles })} />)
    expect(screen.getByLabelText("Add a task to To Do")).toBeInTheDocument()
    expect(screen.queryByLabelText("Add a task to In Progress")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Add a task to Client Approval")).not.toBeInTheDocument()

    const video = new File(["x"], "Cut.mp4", { type: "video/mp4" })
    fireEvent.drop(screen.getByRole("region", { name: "Client Approval" }), {
      dataTransfer: { files: [video], types: ["Files"] },
    })
    expect(onDropFiles).not.toHaveBeenCalled()
    fireEvent.drop(screen.getByRole("region", { name: "In Progress" }), {
      dataTransfer: { files: [video], types: ["Files"] },
    })
    expect(onDropFiles).toHaveBeenCalledWith("inProgress", [video])
  })
})

describe("ProjectTaskList — Period column (payroll period round C)", () => {
  it("is offered, hidden by default (not in the project or Global View defaults)", () => {
    expect(ALL_LIST_COLUMNS).toContain("period")
    expect(GLOBAL_LIST_COLUMNS).toContain("period")
    expect(LIST_COLUMN_LABELS.period).toBe("Period")
    render(<ProjectTaskList {...props()} />)
    expect(screen.queryByLabelText("Resize Period")).not.toBeInTheDocument()
  })

  it("shows each task's period name, or \"No period\"", () => {
    render(
      <ProjectTaskList
        {...props({
          columns: ["period", "status"],
          tasks: [
            { ...task("t1", IN_PROGRESS, "With a period"), payrollPeriodId: "pp-oct", payrollPeriodName: "October 2026" },
            task("t2", IN_PROGRESS, "Without one"),
          ],
        })}
      />
    )
    expect(screen.getByLabelText("Resize Period")).toBeInTheDocument()
    expect(stage("In Progress").getByText("October 2026")).toBeInTheDocument()
    expect(stage("In Progress").getByText("No period")).toBeInTheDocument()
  })
})
