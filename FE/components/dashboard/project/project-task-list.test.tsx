import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import ProjectTaskList, {
  ALL_LIST_COLUMNS,
  GLOBAL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  type ProjectTaskListProps,
} from "@/components/dashboard/project/project-task-list"
import type { TaskListItemResponse } from "@/lib/api"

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
  localStorage.clear()
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => true)
})

describe("ProjectTaskList", () => {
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
