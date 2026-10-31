import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react"

import { toast } from "@/components/ui/toast"
import ProjectTaskList, {
  ALL_LIST_COLUMNS,
  GLOBAL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  openFeedbackText,
  type ProjectTaskListProps,
} from "@/components/dashboard/project/project-task-list"
import { useTaskListColumns } from "@/components/dashboard/project/use-task-list-columns"
import type { TaskListItemResponse, TaskMediaSummaryResponse, WorkspaceSettingsResponse } from "@/lib/api"
import { ApiError, getWorkspaceSettings, updateTask, updateTaskPricing } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { saveTaskPricing } from "@/lib/task-pricing"
import { getTaskColumns } from "@/lib/api/tasks"
import { getAssignableOutsiders } from "@/lib/api"

// Passes through to the real board; a test reads the props to play out a drag, which jsdom can't do with a pointer.
const board = vi.hoisted(() => ({
  props: null as null | (Record<string, (arg: unknown) => void> & { value: Record<string, TaskListItemResponse[]> }),
}))
vi.mock("@/components/reui/kanban", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/reui/kanban")>()
  return {
    ...actual,
    Kanban: (kanbanProps: Parameters<typeof actual.Kanban>[0]) => {
      board.props = kanbanProps as never
      return <actual.Kanban {...kanbanProps} />
    },
  }
})

vi.mock("@/lib/api/tasks", async original => ({ ...await original<typeof import("@/lib/api/tasks")>(), getTaskColumns: vi.fn(async () => ({ data: { columns: [], values: [] } })) }))

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  updateTaskPricing: vi.fn(),
  updateTask: vi.fn(),
  getAssignableOutsiders: vi.fn(),
  getWorkspaceSettings: vi.fn(),
  getExchangeRates: vi.fn(async () => ({ data: { live: false, rates: [{ code: "USD", vnd: 25000 }, { code: "VND", vnd: 1 }] } })),
}))

// The Details panel itself is WP0.6's (and tested there); here it only has to open in its Sheet and show what the
// row handed it.
vi.mock("@/components/dashboard/task-details/task-details-panel", async () => {
  const { SheetContent, SheetTitle } = await import("@/components/ui/sheet")
  return {
    TaskDetailsPanel: (panel: { title: string; shownElsewhere?: readonly string[]; place?: unknown; context: { canManage: boolean; canViewMoney: boolean } }) => (
      <SheetContent>
        <SheetTitle>{panel.title}</SheetTitle>
        <p data-testid="details-shown">{(panel.shownElsewhere ?? []).join(",")}</p>
        <p data-testid="details-context">{`manage=${panel.context.canManage} money=${panel.context.canViewMoney}`}</p>
        <p data-testid="details-place">{JSON.stringify(panel.place ?? null)}</p>
      </SheetContent>
    ),
  }
})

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

/**
 * The status pill in a cell: the read-only chip (a locked cell also holds its lock and the reason's hidden
 * description), or the status menu's trigger dressed as the same chip.
 */
const chipIn = (cell: HTMLElement) =>
  (cell.querySelector<HTMLElement>('[data-slot="status-chip"]') ?? cell.querySelector<HTMLElement>('[role="combobox"]'))!

beforeEach(() => {
  vi.mocked(getTaskColumns).mockReset().mockResolvedValue({ data: { columns: [], values: [] } } as never)
  // Unknown review switches unless a test says otherwise: chips at a review decision then omit the name.
  vi.mocked(getWorkspaceSettings).mockReset().mockRejectedValue(new Error("not loaded in this test"))
  vi.mocked(getAssignableOutsiders).mockReset().mockResolvedValue({ code: 200, message: "OK", data: [] })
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

  it("reads custom columns a few at a time, because Global View reads one per project and brand", async () => {
    let reading = 0
    let peak = 0
    vi.mocked(getTaskColumns).mockImplementation(async () => {
      peak = Math.max(peak, ++reading)
      await new Promise(resolve => setTimeout(resolve))
      reading--
      return { data: { columns: [], values: [] } } as never
    })
    const tasks = Array.from({ length: 20 }, (_, index) => ({ ...task(`row-${index}`, WAITING), workspaceId: `folder-${index}` }))
    render(<ProjectTaskList {...props({ tasks, workspaceId: null, placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: null, subfolder: null }) })} />)
    await waitFor(() => expect(getTaskColumns).toHaveBeenCalledTimes(20))
    expect(peak).toBe(6)
  })

  it("keeps the custom columns that loaded when one read fails, and says so once", async () => {
    const failed = vi.spyOn(toast, "add")
    vi.mocked(getTaskColumns).mockImplementation(async (workspaceId, clientId) => {
      if (workspaceId !== "ws-1") throw new Error("timeout")
      return { data: { columns: [{ id: workspaceId, clientId, name: "Flag", type: "CHECKBOX", options: [], sortOrder: 0 }], values: [] } } as never
    })
    const tasks = [task("first", WAITING), { ...task("second", WAITING), workspaceId: "september" }, { ...task("third", WAITING), workspaceId: "august" }]
    render(<ProjectTaskList {...props({ tasks, workspaceId: null, onSetColumnValue: vi.fn(async () => null),
      placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: null, subfolder: null }) })} />)
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Flag" })).toBeInTheDocument())
    expect(failed.mock.calls.filter(([message]) => message.title === "Could not load custom task columns")).toHaveLength(1)
    failed.mockRestore()
  })

  it("keeps every sortable item mounted and draws only the rows near the viewport", () => {
    let report!: IntersectionObserverCallback
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { report = callback }
      observe() {}
      unobserve() {}
      disconnect() {}
    })
    try {
      const { container } = render(<ProjectTaskList {...props({ tasks: [task("first", WAITING), task("second", WAITING)] })} />)
      const items = container.querySelectorAll("[data-slot='kanban-item']")
      expect(items).toHaveLength(2)
      expect(container.querySelector("[data-task-row]")).toBeNull()
      act(() => report([{ target: items[0].firstElementChild!, isIntersecting: true, boundingClientRect: { height: 52 } } as never], {} as IntersectionObserver))
      expect([...container.querySelectorAll("[data-task-row]")].map(row => row.getAttribute("data-task-row"))).toEqual(["first"])
      expect(container.querySelectorAll("[data-slot='kanban-item']")).toHaveLength(2)
    } finally { vi.unstubAllGlobals() }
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
    expect(own).toHaveTextContent("250.000 đ")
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
    expect(gridOf(screen.getByText("Legacy own cut"))).toHaveTextContent("320.000 đ")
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

  it("reads the columns of its projects again when the page says they changed (BUG-S3-011)", async () => {
    const stale = { id: "c1", clientId: 10, name: "GPT-QA-Platform", type: "TEXT", options: [], sortOrder: 0 }
    vi.mocked(getTaskColumns).mockResolvedValue({ data: { columns: [stale], values: [] } } as never)
    const base = { tasks: [task("first", WAITING)], workspaceId: null,
      placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: { id: 10, name: "Project" }, subfolder: null }) }
    const { rerender } = render(<ProjectTaskList {...props({ ...base, columnsRevision: 0 })} />)
    await waitFor(() => expect(screen.getByText("GPT-QA-Platform")).toBeInTheDocument())

    // The column is deleted: the page's own copy is empty and its counter moved.
    vi.mocked(getTaskColumns).mockResolvedValue({ data: { columns: [], values: [] } } as never)
    rerender(<ProjectTaskList {...props({ ...base, columnsRevision: 1 })} />)
    await waitFor(() => expect(screen.queryByText("GPT-QA-Platform")).not.toBeInTheDocument())
  })

  it("offers 'Add a column' only to someone the server lets write columns (BUG-S3-010)", () => {
    const { rerender } = render(<ProjectTaskList {...props({ onAddColumn: vi.fn(), canEditColumns: true })} />)
    expect(screen.getByRole("button", { name: "Add a column" })).toBeInTheDocument()

    // A Supervisor who is not an agency Owner/Admin: the server answers 403 to every column write.
    rerender(<ProjectTaskList {...props({ onAddColumn: vi.fn(), canEditColumns: false })} />)
    expect(screen.queryByRole("button", { name: "Add a column" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Column options" })).toBeInTheDocument()
  })

  it("keeps the old rule when the page does not say: a manager may add a column", () => {
    render(<ProjectTaskList {...props({ onAddColumn: vi.fn() })} />)
    expect(screen.getByRole("button", { name: "Add a column" })).toBeInTheDocument()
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
    // WP3.D: the design system's Empty, not a hand-made line.
    expect(screen.getByText("No tasks match.").closest('[data-slot="empty"]')).not.toBeNull()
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

  it("S3B-002: the menu shows the current status first, as the selected entry; picking it sends nothing", async () => {
    const onSetStatus = vi.fn()
    render(<ProjectTaskList {...props({ canManage: false, moveActor: editor, onSetStatus, tasks: [mine("mine", IN_PROGRESS)] })} />)
    fireEvent.click(within(statusCell("mine")).getByRole("combobox"))
    const options = await screen.findAllByRole("option")
    expect(options[0]).toHaveTextContent("In progress")
    expect(options[0]).toHaveAttribute("aria-selected", "true")
    // Only the entry for the status it already has is marked: every other entry is a real move.
    expect(options.slice(1).some((option) => option.textContent === "In progress")).toBe(false)
    fireEvent.click(options[0])
    expect(onSetStatus).not.toHaveBeenCalled()
  })

  it("locks an editor's status menu while T4 is on, and says why", () => {
    render(
      <ProjectTaskList
        {...props({ canManage: false, moveActor: { ...editor, editorsLocked: true }, tasks: [mine("mine", IN_PROGRESS)] })}
      />
    )
    expect(within(statusCell("mine")).queryByRole("combobox")).not.toBeInTheDocument()
    // CO-14: the reason sits behind a lock after the chip (keyboard-reachable), never only in a title=.
    const reason = "Your agency locked status changes for editors. Use Start, Submit for review or Confirm fix done."
    expect(within(statusCell("mine")).getByRole("button", { name: "Why the status is locked" })).toHaveAccessibleDescription(reason)
    expect(statusCell("mine").querySelector("[title]")).toBeNull()
  })

  it("leaves an editor's Overdue and with-the-client tasks to a manager", () => {
    render(
      <ProjectTaskList
        {...props({ canManage: false, moveActor: editor, tasks: [mine("late", OVERDUE), mine("sent", SENT)] })}
      />
    )
    expect(within(statusCell("late")).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(statusCell("sent")).queryByRole("combobox")).not.toBeInTheDocument()
    expect(within(statusCell("sent")).getByRole("button", { name: "Why the status is locked" })).toHaveAccessibleDescription(
      "This task is with the client. A manager moves it from here."
    )
    expect(statusCell("sent").querySelector("[title]")).toBeNull()
  })

  it("CO-14: the lock opens its reason as a tip (a tap toggles it), and the chip keeps it as its description", async () => {
    render(
      <ProjectTaskList
        {...props({ canManage: false, moveActor: editor, tasks: [mine("sent", SENT)] })}
      />
    )
    const reason = "This task is with the client. A manager moves it from here."
    const cell = statusCell("sent")
    // The chip itself says the status; its wrapper carries the reason as the description.
    expect(chipIn(cell)).toHaveTextContent(/^Sent to client$/)
    expect(chipIn(cell).parentElement).toHaveAccessibleDescription(reason)
    // No per-row text: the reason isn't printed until asked for.
    expect(within(cell).getByText(reason)).not.toBeVisible()

    const lock = within(cell).getByRole("button", { name: "Why the status is locked" })
    fireEvent.pointerDown(lock, { pointerType: "touch" })
    fireEvent.click(lock)
    expect(await screen.findByText(reason, { selector: '[data-slot="tooltip-content"]' })).toBeInTheDocument()
  })

  it("CO-14: an editable status, or a read-only one with nothing to say, has no lock", () => {
    render(
      <ProjectTaskList
        {...props({
          canManage: false,
          moveActor: editor,
          tasks: [mine("mine", IN_PROGRESS), { ...task("theirs", IN_PROGRESS), assigneeId: "ed-2" }],
        })}
      />
    )
    expect(within(statusCell("mine")).queryByRole("button", { name: "Why the status is locked" })).toBeNull()
    expect(within(statusCell("theirs")).queryByRole("button", { name: "Why the status is locked" })).toBeNull()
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
  it("is offered, and shows only when the page passes it (it is a D10 default now: use-task-list-columns.test)", () => {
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

describe("ProjectTaskList — one status language and the D10 columns (WP1.B)", () => {
  const A3 = "Đang sửa feedback (nội bộ)"
  const A5 = "Đã gửi video (khách)"
  const A6 = "Đã nhận feedback (khách)"
  const A7 = "Đã sửa feedback (khách)"
  const member = (userId: string, displayName: string, role = "MEMBER"): WorkspaceMemberRow => ({
    userId, displayName, username: null, avatarUrl: null, role: role as WorkspaceMemberRow["role"],
  })
  const roster = [member("ed-1", "Dang"), member("linh", "Linh"), member("mai", "Mai", "ADMIN"), member("owner", "Olivia", "OWNER")]
  // Every switch the turn words read, as a board member gets them (WorkspaceSettingsServiceImpl: any member may read).
  const SWITCHES = {
    workspaceId: "ws-1",
    extendedEditorPermissions: false,
    supervisorReviewEveryRound: false,
    moveOnClientChanges: true,
    moveToReviewWhenReady: false,
    autoSubmitRevisedVersions: false,
  } as WorkspaceSettingsResponse
  const rows: TaskListItemResponse[] = [
    { ...task("a6", A6), assigneeId: "ed-1", managerId: "mai", clientChangesOpen: true },
    { ...task("a3", A3), assigneeId: "linh", managerId: "mai" },
    { ...task("a7", A7), assigneeId: "ed-1", managerId: "mai" },
    { ...task("a5", A5), assigneeId: "ed-1", managerId: "mai", clientChangesOpen: false },
    task("waiting", WAITING),
  ]
  const editorActor = { isAdmin: false, userId: "ed-1", editorsLocked: false }
  const statusCell = (title: string) => {
    const header = gridOf(screen.getByLabelText("Resize Task"))
    const statusAt = [...header.children].findIndex((c) => c.textContent?.trim() === "Status")
    return gridOf(screen.getByText(title)).children[statusAt] as HTMLElement
  }
  const summary = (over: Partial<TaskMediaSummaryResponse> = {}): TaskMediaSummaryResponse => ({
    taskId: "t", outputCount: 1, latestVersion: 3, playbackId: null, thumbnailToken: null, durationMs: null,
    openFeedbackCount: 2, outputs: [], ...over,
  })

  describe("status chips say the exact status and who acts next (D9)", () => {
    // The same rows for an Editor (testeditor), the task's Manager, and an Owner who is not its Manager (testuser).
    // Turn rules: lib/task-turn.ts (TaskStatusCatalog); A7's name depends on the board's extendedEditorPermissions.
    it.each([
      {
        viewer: "the editor", currentUserId: "ed-1", canManage: false, moveActor: editorActor,
        a6: "Client requested changes · with you", a7: "Client feedback fixed · with Mai",
      },
      {
        viewer: "the task's Manager", currentUserId: "mai", canManage: true, moveActor: { isAdmin: true, userId: "mai", editorsLocked: false },
        a6: "Client requested changes · with Dang", a7: "Client feedback fixed · with you",
      },
      {
        viewer: "an Owner who is not its Manager", currentUserId: "owner", canManage: true, moveActor: { isAdmin: true, userId: "owner", editorsLocked: false },
        a6: "Client requested changes · with Dang", a7: "Client feedback fixed · with Mai",
      },
    ])("for $viewer", async ({ currentUserId, canManage, moveActor, a6, a7 }) => {
      vi.mocked(getWorkspaceSettings).mockResolvedValue({ data: SWITCHES } as never)
      render(<ProjectTaskList {...props({ tasks: rows, members: roster, currentUserId, canManage, moveActor, columns: ["status", "due"] })} />)
      await waitFor(() => expect(statusCell("a7")).toHaveTextContent(a7))
      expect(statusCell("a6")).toHaveTextContent(a6)
      expect(statusCell("a3")).toHaveTextContent("Fixing internal feedback · with Linh")
      // No Manager on the task: "a manager", never a guessed name.
      expect(statusCell("waiting")).toHaveTextContent("Waiting to assign · with a manager")
      // Sent to client on a server without B1's clientApproved: the list can't tell "waiting" from "approved".
      expect(chipIn(statusCell("a5"))).toHaveTextContent(/^Sent to client$/)
    })

    // B1 (CO-17): the server says whether the client approved, so Sent to client names who acts next.
    it.each([
      { viewer: "the editor", currentUserId: "ed-1", canManage: false, approved: "Sent to client · with Mai" },
      { viewer: "the task's Manager", currentUserId: "mai", canManage: true, approved: "Sent to client · with you" },
      { viewer: "an Owner who is not its Manager", currentUserId: "owner", canManage: true, approved: "Sent to client · with Mai" },
    ])("B1, for $viewer: approved → a manager's turn; not yet → the client's", ({ currentUserId, canManage, approved }) => {
      const sent = (id: string, extra: Partial<TaskListItemResponse>) =>
        ({ ...task(id, A5), assigneeId: "ed-1", managerId: "mai", clientChangesOpen: false, ...extra }) as TaskListItemResponse
      render(<ProjectTaskList {...props({
        tasks: [
          sent("approved", { clientApproved: true }),
          sent("waiting-client", { clientApproved: false }),
          sent("no-manager", { clientApproved: true, managerId: null }),
          sent("changes", { clientApproved: false, clientChangesOpen: true }),
        ],
        members: roster, currentUserId, canManage, columns: ["status"],
      })} />)
      expect(statusCell("approved")).toHaveTextContent(approved)
      expect(statusCell("waiting-client")).toHaveTextContent("Sent to client · with the client")
      expect(statusCell("no-manager")).toHaveTextContent("Sent to client · with a manager")
      // C2 off: the request is marked and the status stays — the fix is the editor's.
      expect(statusCell("changes")).toHaveTextContent(currentUserId === "ed-1" ? "Sent to client · with you" : "Sent to client · with Dang")
    })

    it("omits the name at a review decision while the board's switches are unknown", () => {
      render(<ProjectTaskList {...props({ tasks: rows, members: roster, currentUserId: "ed-1", canManage: false, moveActor: editorActor, columns: ["status"] })} />)
      expect(chipIn(statusCell("a7"))).toHaveTextContent(/^Client feedback fixed$/)
      // Turns that don't depend on the switches still show.
      expect(statusCell("a6")).toHaveTextContent("Client requested changes · with you")
    })

    it("paints the chip in its stage's hue — the same stage as the group the row sits in", () => {
      render(<ProjectTaskList {...props({ tasks: rows, members: roster, currentUserId: "ed-1", canManage: false, moveActor: editorActor, columns: ["status"] })} />)
      const chip = statusCell("a6").querySelector('[data-slot="status-chip"]') as HTMLElement
      expect(chip).toHaveAttribute("data-stage", "revisions")
      expect(chip.className).toContain("text-orange-800")
      const group = chip.closest("section") as HTMLElement
      expect(group).toHaveAttribute("aria-label", "In Revisions")
      expect(group.className).toContain("border-l-orange-500")
      expect(statusCell("a7").querySelector('[data-slot="status-chip"]')).toHaveAttribute("data-stage", "client")
    })

    it("dresses an editable status menu as the same chip", () => {
      render(<ProjectTaskList {...props({
        tasks: [{ ...task("mine", IN_PROGRESS), assigneeId: "ed-1" }],
        members: roster, currentUserId: "ed-1", canManage: false, moveActor: editorActor, columns: ["status"],
      })} />)
      const trigger = within(statusCell("mine")).getByRole("combobox", { name: "Status: In progress · with you" })
      expect(trigger).toHaveAttribute("data-stage", "inProgress")
      expect(trigger).toHaveTextContent("In progress · with you")
    })

    it("reads each board's switches once, however often the rows change", async () => {
      vi.mocked(getWorkspaceSettings).mockResolvedValue({ data: SWITCHES } as never)
      const tasks = [rows[2], { ...rows[0], workspaceId: "ws-2" }]
      const { rerender } = render(<ProjectTaskList {...props({ tasks, members: roster, columns: ["status"] })} />)
      await waitFor(() => expect(getWorkspaceSettings).toHaveBeenCalledTimes(2))
      rerender(<ProjectTaskList {...props({ tasks: [...tasks].reverse(), members: roster, columns: ["status"] })} />)
      rerender(<ProjectTaskList {...props({ tasks: [{ ...tasks[0], version: 2 }, tasks[1]], members: roster, columns: ["status"] })} />)
      expect(vi.mocked(getWorkspaceSettings).mock.calls.map(([id]) => id).sort()).toEqual(["ws-1", "ws-2"])
    })
  })

  describe("D10 default columns", () => {
    it("shows the owner's set in the owner's order to a viewer with no saved layout", () => {
      const { result } = renderHook(() => useTaskListColumns("global:ws-1", GLOBAL_LIST_COLUMNS))
      render(<ProjectTaskList {...props({ columns: result.current.columns })} />)
      expect(screen.getAllByRole("separator", { name: /^Resize / }).map((el) => el.getAttribute("aria-label"))).toEqual([
        "Resize Task", "Resize Status", "Resize Deadline", "Resize Project", "Resize Open feedback", "Resize Chat",
        "Resize Assignee", "Resize Manager", "Resize Pricing", "Resize Period",
      ])
    })

    it("drops a header-hidden list saved under visibility version 1, keeping its widths and order (PLAN-REVIEW #8)", () => {
      localStorage.setItem("test-columns", JSON.stringify({
        order: ["task", "assignee", "due", "status"], widths: { due: 150 }, hidden: ["status", "due"], visibilityVersion: 1,
      }))
      render(<ProjectTaskList {...props()} />)
      expect(screen.getAllByRole("separator", { name: /^Resize / }).map((el) => el.getAttribute("aria-label"))).toEqual([
        "Resize Task", "Resize Assignee", "Resize Deadline", "Resize Status",
      ])
      expect(gridOf(screen.getByLabelText("Resize Task")).style.gridTemplateColumns).toContain("150px")
    })

    it("still hides what the viewer hid from the header under version 2", () => {
      localStorage.setItem("test-columns", JSON.stringify({ hidden: ["due"], visibilityVersion: 2 }))
      render(<ProjectTaskList {...props()} />)
      expect(screen.queryByLabelText("Resize Deadline")).not.toBeInTheDocument()
      expect(screen.getByLabelText("Resize Status")).toBeInTheDocument()
    })

    it("renders the same when the browser refuses storage", () => {
      const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("blocked")
      })
      try {
        render(<ProjectTaskList {...props()} />)
        expect(screen.getByLabelText("Resize Status")).toBeInTheDocument()
        expect(screen.getByText("t1")).toBeInTheDocument()
      } finally {
        getItem.mockRestore()
      }
    })

    it("gives Status a track wide enough for the longest status with its turn, so the name isn't cut", () => {
      // Measured in Inter 12 px/500: "Client requested changes · with " 185 px + the chip's border/padding/dot/gap 27 px +
      // the cell's padding and rule 22 px = 234 px before the name; 248 px cut even "· with you" (206 px of text).
      render(<ProjectTaskList {...props({ columns: ["status", "revisions"] })} />)
      const header = gridOf(screen.getByLabelText("Resize Task"))
      const tracks = header.style.gridTemplateColumns.split(" ")
      const trackOf = (label: string) => parseFloat(tracks[[...header.children].findIndex((c) => c.textContent?.trim() === label)])
      expect(trackOf("Status")).toBeGreaterThanOrEqual(234 + 62) // room for a name like "Test Editor"
      // "12 open on current versions" (162 px) + icon and gap (19 px) + cell (22 px).
      expect(trackOf("Open feedback")).toBeGreaterThanOrEqual(203)
      // At 1440 px Status and Deadline still sit in the first screen: checkbox + Task + Status + Deadline.
      render(<ProjectTaskList {...props({ columns: ["status", "due"], layoutKey: "test-columns-1440" })} />)
      const first = gridOf(screen.getAllByLabelText("Resize Task")[1])
      expect(first.style.gridTemplateColumns.split(" ").slice(0, 4).reduce((sum, track) => sum + parseFloat(track), 0)).toBeLessThanOrEqual(800)
    })

    it("names the columns Open feedback and Assignee", () => {
      expect(LIST_COLUMN_LABELS.revisions).toBe("Open feedback")
      expect(LIST_COLUMN_LABELS.assignee).toBe("Assignee")
    })
  })

  describe("Open feedback cell", () => {
    it("says the open notes in words: one output names its version, several say where the count comes from", () => {
      expect(openFeedbackText(summary())).toBe("V3 · 2 open")
      expect(openFeedbackText(summary({ outputCount: 3, openFeedbackCount: 5 }))).toBe("5 open on current versions")
      expect(openFeedbackText(summary({ latestVersion: null, openFeedbackCount: 1 }))).toBe("1 open")
      expect(openFeedbackText(summary({ openFeedbackCount: 0 }))).toBeNull()
      expect(openFeedbackText(undefined)).toBeNull()
    })

    it("B6: counts every live version once notes stay open on an older one; the same words while all sit on the current one", () => {
      // V1's notes still open after V2 landed: they stay in the count.
      expect(openFeedbackText(summary({ openFeedbackCount: 2, openFeedbackAllVersions: 5 }))).toBe("5 open across versions")
      expect(openFeedbackText(summary({ openFeedbackCount: 0, openFeedbackAllVersions: 3 }))).toBe("3 open across versions")
      expect(openFeedbackText(summary({ outputCount: 2, openFeedbackCount: 1, openFeedbackAllVersions: 4 }))).toBe("4 open across versions")
      // Everything open is on the current version(s): the count says where, as before.
      expect(openFeedbackText(summary({ openFeedbackCount: 2, openFeedbackAllVersions: 2 }))).toBe("V3 · 2 open")
      expect(openFeedbackText(summary({ outputCount: 3, openFeedbackCount: 5, openFeedbackAllVersions: 5 }))).toBe("5 open on current versions")
      expect(openFeedbackText(summary({ openFeedbackCount: 0, openFeedbackAllVersions: 0 }))).toBeNull()
      // A server before B6 (no field): the current versions' count, as before.
      expect(openFeedbackText(summary({ openFeedbackCount: 2 }))).toBe("V3 · 2 open")
    })

    it("shows the words on the row, and a dash when nothing is open", () => {
      render(<ProjectTaskList {...props({
        columns: ["revisions"],
        tasks: [task("one", IN_PROGRESS), task("many", IN_PROGRESS), task("none", IN_PROGRESS)],
        media: {
          one: summary({ taskId: "one" }),
          many: summary({ taskId: "many", outputCount: 2, openFeedbackCount: 4 }),
          none: summary({ taskId: "none", openFeedbackCount: 0 }),
        },
      })} />)
      expect(gridOf(screen.getByText("one"))).toHaveTextContent("V3 · 2 open")
      expect(gridOf(screen.getByText("many"))).toHaveTextContent("4 open on current versions")
      expect(gridOf(screen.getByText("none"))).toHaveTextContent("—")
    })

    it("B6: a row whose older version still holds notes says so", () => {
      render(<ProjectTaskList {...props({
        columns: ["revisions"],
        tasks: [task("older", IN_PROGRESS)],
        media: { older: summary({ taskId: "older", openFeedbackCount: 0, openFeedbackAllVersions: 3 }) },
      })} />)
      expect(gridOf(screen.getByText("older"))).toHaveTextContent("3 open across versions")
    })
  })

  describe("Task cell", () => {
    it("says what the subtitle's date is: Created", () => {
      render(<ProjectTaskList {...props({
        tasks: [{ ...task("cut", IN_PROGRESS, "Cut"), createdAt: "2026-09-17T12:00:00" }],
        media: { cut: summary({ taskId: "cut", latestVersion: 2, openFeedbackCount: 0 }) },
      })} />)
      expect(screen.getByText("Created 09/17 · V2")).toBeInTheDocument()
    })

    it("gives a phone row its status chip and due date under the title (the columns sit off to the side)", () => {
      render(<ProjectTaskList {...props({
        tasks: [
          { ...task("dated", IN_PROGRESS, "Dated cut"), assigneeId: "ed-1", deadline: "2026-09-22T00:00:00" },
          task("undated", IN_PROGRESS, "Undated cut"),
        ],
        members: roster, currentUserId: "ed-1", canManage: false, moveActor: editorActor,
      })} />)
      const line = gridOf(screen.getByText("Dated cut")).querySelector('[data-slot="task-phone-line"]') as HTMLElement
      // Only below `sm`, where the Status and Deadline columns are off screen.
      expect(line).toHaveClass("sm:hidden")
      expect(line).toHaveTextContent("In progress · with you")
      expect(line).toHaveTextContent("Due Sep 22")
      // The phone Task cell has ~215 px: the date may drop below, and a long chip takes a second line instead of cutting
      // off who it is with (Inter 12/500: "Client requested changes · with you" needs 233 px as a chip).
      expect(line).toHaveClass("flex-wrap")
      const chip = line.querySelector('[data-slot="status-chip"]') as HTMLElement
      expect(chip).toHaveClass("whitespace-normal", "h-auto", "[&>span:last-child]:whitespace-normal")
      expect(chip).not.toHaveClass("whitespace-nowrap")
      expect(chip).not.toHaveClass("h-6")
      expect(gridOf(screen.getByText("Undated cut")).querySelector('[data-slot="task-phone-line"]')).toHaveTextContent("No deadline")
    })

    it("has a Details button that opens the panel, not the task, and keeps the press from the row", async () => {
      const onOpen = vi.fn()
      const outer = vi.fn()
      render(
        <div onClick={outer} onPointerDown={outer} onKeyDown={outer}>
          <ProjectTaskList {...props({ onOpen })} />
        </div>
      )
      const button = screen.getByRole("button", { name: "Details: t1" })
      expect(gridOf(button)).toBe(gridOf(screen.getByText("t1")))
      // Shown on row hover and focus from `md` up; always there on touch widths.
      expect(button.className).toContain("md:opacity-0")
      expect(button.className).toContain("md:group-hover/row:opacity-100")
      expect(button.className).toContain("md:group-focus-within/row:opacity-100")
      fireEvent.pointerDown(button)
      fireEvent.click(button)
      expect(outer).not.toHaveBeenCalled()
      expect(onOpen).not.toHaveBeenCalled()
      expect(await screen.findByRole("dialog")).toHaveTextContent("t1")
      // The panel leaves out what the row already shows, and edits by the row's own rules.
      expect(screen.getByTestId("details-shown")).toHaveTextContent("assignee,due,status")
      expect(screen.getByTestId("details-context")).toHaveTextContent("manage=true money=true")
    })

    it("hands a reader row's own rules to its Details panel", async () => {
      render(<ProjectTaskList {...props({
        tasks: [task("read", IN_PROGRESS)],
        taskContextOf: () => ({ canManage: false, canViewMoney: false, members: [], moveActor: editorActor }),
      })} />)
      fireEvent.click(screen.getByRole("button", { name: "Details: read" }))
      await screen.findByRole("dialog")
      expect(screen.getByTestId("details-context")).toHaveTextContent("manage=false money=false")
    })

    it("keeps every status, person, date and action on a row at 12 px or more", () => {
      const { container } = render(<ProjectTaskList {...props({
        tasks: [
          { ...task("late", "Quá hạn", "Late cut"), assigneeId: "ed-1", overdue: true, deadline: "2026-09-22T00:00:00" },
          { ...task("own", A6, "Own cut"), assigneeId: "ed-1", clientChangesOpen: true },
        ],
        media: { own: summary({ taskId: "own" }) },
        members: roster, currentUserId: "ed-1", canManage: false, moveActor: editorActor,
        columns: ["status", "due", "project", "revisions", "chat", "assignee"],
        placeOf: () => ({ brand: { id: 1, name: "Jacob" }, project: { id: 10, name: "Spring" }, subfolder: null }),
      })} />)
      const rowsHtml = [...container.querySelectorAll("[data-task-row]")].map((row) => row.outerHTML).join("")
      expect(rowsHtml).not.toMatch(/text-\[(?:[0-9]|10|11)px\]/)
      // "Overdue" is a status: the red flag keeps the 12 px floor too.
      const overdue = gridOf(screen.getByText("Late cut")).querySelector('[data-slot="task-overdue-badge"]')
      expect(overdue).toHaveTextContent("Overdue")
      expect(overdue?.className).toContain("text-xs")
      // The assignee by name; the viewer reads "You".
      expect(within(gridOf(screen.getByText("Own cut"))).getByText("You")).toBeInTheDocument()
    })
  })
})

describe("ProjectTaskList — D13 removed members keep their name, with the marker", () => {
  const member = (userId: string, displayName: string, role = "MEMBER"): WorkspaceMemberRow => ({
    userId, displayName, username: null, avatarUrl: null, role: role as WorkspaceMemberRow["role"],
  })
  // A roster read before the removal still lists Lan; the task's own fields win.
  const roster = [member("lan", "Lan"), member("minh", "Minh"), member("mai", "Mai", "ADMIN")]
  const gone: TaskListItemResponse = {
    ...task("gone", IN_PROGRESS, "Gone cut"), assigneeId: "lan", managerId: "mai",
    assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Lan Tran",
  }
  const readerActor = { isAdmin: false, userId: "minh", editorsLocked: false }

  it("a reader's row names the removed editor with \"Removed from the agency\" on its own line, and no turn for them", () => {
    render(<ProjectTaskList {...props({
      tasks: [gone], members: roster, currentUserId: "minh", canManage: false, moveActor: readerActor, columns: ["assignee", "status"],
    })} />)
    const row = gridOf(screen.getByText("Gone cut"))
    const chip = row.querySelector<HTMLElement>('[data-slot="person-chip"]')!
    expect(chip).toHaveAttribute("data-removed", "AGENCY")
    expect(chip).toHaveTextContent(/^LTLan Tran$/)
    const marker = chip.parentElement!.querySelector('[data-slot="person-chip-marker"]')
    expect(marker).toHaveTextContent(/^Removed from the agency$/)
    expect(row).not.toHaveTextContent("Unassigned")
    // They can't act any more: the chip never says it is their turn.
    expect(row.querySelector('[data-slot="status-chip"]')).toHaveTextContent(/^In progress$/)
  })

  it("a manager's picker keeps the name with the marker under it and never offers the removed person", async () => {
    const onSetAssignee = vi.fn()
    render(<ProjectTaskList {...props({ tasks: [gone], members: roster, currentUserId: "mai", canManage: true, onSetAssignee, columns: ["assignee"] })} />)
    const row = gridOf(screen.getByText("Gone cut"))
    const trigger = within(row).getAllByRole("combobox").find((el) => el.textContent?.includes("Lan Tran"))!
    expect(trigger).toHaveAccessibleDescription("Removed from the agency")
    fireEvent.click(trigger)
    const list = await screen.findByRole("listbox")
    expect(within(list).queryByRole("option", { name: /Lan/ })).not.toBeInTheDocument()
    fireEvent.click(within(list).getByRole("option", { name: /Minh/ }))
    expect(onSetAssignee).toHaveBeenCalledWith(gone, "minh")
  })

  it("someone who only left the folder reads \"No longer in the folder\"", () => {
    render(<ProjectTaskList {...props({
      tasks: [{ ...gone, assigneeRemovedFrom: "FOLDER" }], members: roster, currentUserId: "minh", canManage: false,
      moveActor: readerActor, columns: ["assignee"],
    })} />)
    expect(gridOf(screen.getByText("Gone cut"))).toHaveTextContent("Lan TranNo longer in the folder")
  })

  it("an older API (no fields) behaves as before: the roster decides, and no marker", () => {
    const old = { ...task("old", IN_PROGRESS, "Old cut"), assigneeId: "lan", managerId: "mai" }
    render(<ProjectTaskList {...props({
      tasks: [old], members: roster, currentUserId: "minh", canManage: false, moveActor: readerActor, columns: ["assignee", "status"],
    })} />)
    const row = gridOf(screen.getByText("Old cut"))
    expect(row.querySelector('[data-slot="person-chip"]')).toHaveTextContent("Lan")
    expect(row.querySelector("[data-removed]")).toBeNull()
    expect(row).not.toHaveTextContent(/Removed from|No longer in/)
    expect(row).toHaveTextContent("In progress · with Lan")
  })
})

describe("ProjectTaskList — Duplicate in the row's menus", () => {
  const rowOf = (title: string) => screen.getByText(title).closest("[data-task-row]") as HTMLElement

  it("puts Duplicate… in the ⋯ menu of a row whose folder lets the viewer create tasks", async () => {
    const onDuplicate = vi.fn()
    const onOpen = vi.fn()
    render(<ProjectTaskList {...props({ onDuplicate, onOpen })} />)
    fireEvent.click(screen.getByRole("button", { name: "More actions: t1" }))
    const item = await screen.findByRole("menuitem", { name: "Duplicate…" })
    expect(screen.getByRole("menuitem", { name: "Cancel task" })).toBeInTheDocument()
    fireEvent.click(item)
    expect(onDuplicate).toHaveBeenCalledWith(expect.objectContaining({ id: "t1" }))
    // The button and its menu are not the row: nothing opened behind them.
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("leaves Duplicate out for a viewer who can't create tasks there", async () => {
    render(<ProjectTaskList {...props({ canManage: false, onDuplicate: vi.fn() })} />)
    fireEvent.click(screen.getByRole("button", { name: "More actions: t1" }))
    expect(await screen.findByRole("menuitem", { name: "Open" })).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Duplicate…" })).not.toBeInTheDocument()
  })

  it("takes each row's own folder access on Global View", async () => {
    render(
      <ProjectTaskList
        {...props({
          tasks: [task("mine", IN_PROGRESS), { ...task("theirs", IN_PROGRESS), workspaceId: "ws-2" }],
          onDuplicate: vi.fn(),
          taskContextOf: (row) => ({
            canManage: row.workspaceId === "ws-1",
            members: [],
            moveActor: { isAdmin: row.workspaceId === "ws-1", userId: "me", editorsLocked: false },
          }),
        })}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "More actions: theirs" }))
    expect(await screen.findByRole("menuitem", { name: "Open" })).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Duplicate…" })).not.toBeInTheDocument()
  })

  it("opens the right-click menu on a row with Duplicate… in it", async () => {
    const onDuplicate = vi.fn()
    render(<ProjectTaskList {...props({ onDuplicate })} />)
    fireEvent.contextMenu(rowOf("t2"))
    await waitFor(() => expect(screen.getByRole("menu")).toBeInTheDocument())
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate…" }))
    expect(onDuplicate).toHaveBeenCalledWith(expect.objectContaining({ id: "t2" }))
  })

  it("offers no Duplicate where the page gives no way to duplicate", async () => {
    render(<ProjectTaskList {...props()} />)
    fireEvent.contextMenu(rowOf("t1"))
    await waitFor(() => expect(screen.getByRole("menu")).toBeInTheDocument())
    expect(screen.getByRole("menuitem", { name: "Rename" })).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Duplicate…" })).not.toBeInTheDocument()
  })
})

describe("A row's Assignee picker and the agency's other people", () => {
  const a = { ...task("a", WAITING, "First task"), workspaceId: "october" }
  const b = { ...task("b", WAITING, "Second task"), workspaceId: "october" }
  const c = { ...task("c", WAITING, "Third task"), workspaceId: "september" }

  function openRowPicker(title: string) {
    fireEvent.click(within(gridOf(screen.getByText(title))).getAllByRole("combobox").find((el) => el.textContent?.includes("No assignee"))!)
  }

  it("offers them for the row's own folder", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue({
      code: 200,
      message: "OK",
      data: [{ userId: "nam", username: "nam", displayName: "Nam Pham", avatarUrl: null }],
    })
    render(<ProjectTaskList {...props({ tasks: [a], columns: ["assignee"] })} />)

    openRowPicker("First task")

    expect(await screen.findByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).toHaveBeenCalledWith("october")
  })

  it("offers them while the selection stays in one folder", async () => {
    // Not "october": the answer above is shared for a while.
    const november = [{ ...a, workspaceId: "november" }, { ...b, workspaceId: "november" }]
    render(<ProjectTaskList {...props({ tasks: november, columns: ["assignee"], selected: new Set(["a", "b"]) })} />)

    openRowPicker("First task")

    await waitFor(() => expect(getAssignableOutsiders).toHaveBeenCalledWith("november"))
  })

  it("asks nothing for a selection across folders", async () => {
    render(<ProjectTaskList {...props({ tasks: [a, c], columns: ["assignee"], selected: new Set(["a", "c"]) })} />)

    openRowPicker("First task")

    await screen.findByRole("listbox")
    expect(getAssignableOutsiders).not.toHaveBeenCalled()
  })
})

describe("ProjectTaskList — ticked rows move together", () => {
  // Someone is on them: a task with nobody on it can only wait in To Do.
  const rows = [task("t1", WAITING), task("t2", IN_PROGRESS), task("t3", IN_PROGRESS)].map((row) => ({ ...row, assigneeId: "ed-1" }))

  function dragToRevisions(id: string) {
    const stages = board.props!.value
    const dragged = rows.find((row) => row.id === id)!
    act(() => {
      board.props!.onDragStart({ active: { id } })
      board.props!.onValueChange({
        ...stages,
        inProgress: stages.inProgress.filter((row) => row.id !== id),
        revisions: [dragged],
      })
    })
    act(() => {
      board.props!.onDragEnd({ active: { id } })
    })
  }

  async function pickRevisionInMenu(id: string) {
    fireEvent.click(within(gridOf(screen.getByText(id))).getByRole("combobox", { name: /^Status:/ }))
    const option = await screen.findByRole("option", { name: /^Revision/ })
    fireEvent.pointerDown(option, { pointerType: "mouse", button: 0 })
    fireEvent.click(option, { detail: 1 })
  }

  it("dragging a ticked row moves every ticked row, and clears the ticks once done", () => {
    const onSetStatus = vi.fn()
    const onSetStatusMany = vi.fn()
    const onSelectedChange = vi.fn()
    render(<ProjectTaskList {...props({ tasks: rows, selected: new Set(["t2", "t3"]), onSetStatus, onSetStatusMany, onSelectedChange })} />)

    dragToRevisions("t2")

    expect(onSetStatus).not.toHaveBeenCalled()
    expect(onSetStatusMany).toHaveBeenCalledTimes(1)
    const [moved, status, onDone] = onSetStatusMany.mock.calls[0]
    expect(moved.map((row: TaskListItemResponse) => row.id)).toEqual(["t2", "t3"])
    expect(status).toBe("Revision")
    onDone()
    expect(onSelectedChange).toHaveBeenCalledWith(new Set())
  })

  it("dragging a row that isn't ticked moves only that row", () => {
    const onSetStatus = vi.fn()
    const onSetStatusMany = vi.fn()
    render(<ProjectTaskList {...props({ tasks: rows, selected: new Set(["t3"]), onSetStatus, onSetStatusMany })} />)

    dragToRevisions("t2")

    expect(onSetStatusMany).not.toHaveBeenCalled()
    expect(onSetStatus).toHaveBeenCalledWith(rows[1], "Revision", "DRAG")
  })

  it("a page without the bulk move keeps the one-row move", () => {
    const onSetStatus = vi.fn()
    render(<ProjectTaskList {...props({ tasks: rows, selected: new Set(["t2", "t3"]), onSetStatus })} />)

    dragToRevisions("t2")

    expect(onSetStatus).toHaveBeenCalledWith(rows[1], "Revision", "DRAG")
  })

  it("the status menu of a ticked row moves every ticked row", async () => {
    const onSetStatus = vi.fn()
    const onSetStatusMany = vi.fn()
    render(<ProjectTaskList {...props({ tasks: rows, selected: new Set(["t2", "t3"]), onSetStatus, onSetStatusMany })} />)

    await pickRevisionInMenu("t2")

    expect(onSetStatus).not.toHaveBeenCalled()
    expect(onSetStatusMany.mock.calls[0][0].map((row: TaskListItemResponse) => row.id)).toEqual(["t2", "t3"])
    expect(onSetStatusMany.mock.calls[0][1]).toBe("Revision")
  })

  it("the status menu of a row that isn't ticked moves only that row", async () => {
    const onSetStatus = vi.fn()
    const onSetStatusMany = vi.fn()
    render(<ProjectTaskList {...props({ tasks: rows, selected: new Set(["t3"]), onSetStatus, onSetStatusMany })} />)

    await pickRevisionInMenu("t2")

    expect(onSetStatusMany).not.toHaveBeenCalled()
    expect(onSetStatus).toHaveBeenCalledWith(rows[1], "Revision", "MENU")
  })
})
