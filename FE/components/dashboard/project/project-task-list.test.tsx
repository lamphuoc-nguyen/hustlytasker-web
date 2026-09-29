import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import ProjectTaskList, { type ProjectTaskListProps } from "@/components/dashboard/project/project-task-list"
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
    jobPriceUSD: null,
    profitVND: null,
    isArchived: false,
    isPenalized: false,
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
    projectHasTasks: true,
    onMoved: vi.fn(),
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
    onSetDeadline: vi.fn(async () => null),
    onSetStatus: vi.fn(),
    onSetAssignee: vi.fn(),
    onCancel: vi.fn(),
    onSetRawFootage: vi.fn(async () => null),
    onPickRawFiles: vi.fn(),
    workspaceId: "ws-1",
    clientId: 10,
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
      "Waiting to assign",
      "Assigned",
      "In Progress",
      "Internal Review",
      "Client Review",
      "Overdue",
      "Completed",
    ]) {
      expect(toggleFor(title)).toBeInTheDocument()
    }
  })

  it("heads the whole list once, above every stage", () => {
    render(<ProjectTaskList {...props()} />)
    expect(screen.getAllByLabelText("Resize Task")).toHaveLength(1)
    // It sits outside the stages, not inside one of them.
    expect(stage("Waiting to assign").queryByLabelText("Resize Task")).not.toBeInTheDocument()
  })

  it("says why an empty stage is empty", () => {
    render(<ProjectTaskList {...props()} />)
    expect(stage("Completed").getByText("Nothing delivered yet.")).toBeInTheDocument()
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
      ["Waiting to assign", "t1"],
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
    expect(stage("Waiting to assign").getByText("t1")).toBeInTheDocument()
  })

  it("selects a whole stage from its heading, and only that stage", () => {
    const onSelectedChange = vi.fn()
    render(<ProjectTaskList {...props({ onSelectedChange })} />)
    fireEvent.click(screen.getByLabelText("Select every task in In Progress"))
    expect(onSelectedChange).toHaveBeenCalledWith(new Set(["t2", "t3"]))
  })

  it("has nothing to select in an empty stage", () => {
    render(<ProjectTaskList {...props()} />)
    // base-ui renders its checkbox as a span, so "disabled" is an attribute rather than the property.
    expect(screen.getByLabelText("Select every task in Completed")).toHaveAttribute("aria-disabled", "true")
  })

  it("says so plainly when nothing matches, instead of showing seven empty stages", () => {
    render(<ProjectTaskList {...props({ tasks: [] })} />)
    expect(screen.getByText("No tasks match.")).toBeInTheDocument()
    expect(screen.queryByLabelText(/^(Collapse|Expand) Completed$/)).not.toBeInTheDocument()
  })

  it("keeps a click in a cell that is a control from opening the task", () => {
    const onOpen = vi.fn()
    const done = { id: "c1", clientId: 10, name: "Done", type: "CHECKBOX" as const, options: [], sortOrder: 0 }
    render(<ProjectTaskList {...props({ onOpen, customColumns: [done], columns: ["type", "assignee", "due", "status"] })} />)
    const header = gridOf(screen.getByLabelText("Resize Task"))
    const row = gridOf(screen.getByText("t1"))
    const cellUnder = (heading: string) =>
      row.children[[...header.children].findIndex((c) => c.textContent?.trim() === heading)] as HTMLElement

    // The custom checkbox, and the padding around it.
    fireEvent.click(within(cellUnder("Done")).getByLabelText("Done"))
    fireEvent.click(cellUnder("Done"))
    // The assignee picker's cell, around the picker; the due date's cell, which sets the date for an admin.
    fireEvent.click(cellUnder("Assignee"))
    fireEvent.click(cellUnder("Due date"))
    expect(onOpen).not.toHaveBeenCalled()

    // A read-only cell still opens the task.
    fireEvent.click(cellUnder("Type"))
    expect(onOpen).toHaveBeenCalledWith("t1")
  })

  it("sets a due date from the cell, saved as that day", async () => {
    const onSetDeadline = vi.fn(async () => null)
    render(<ProjectTaskList {...props({ onSetDeadline })} />)
    fireEvent.click(stage("Waiting to assign").getByLabelText("Set a due date"))
    // The calendar opens on the current month; any day will do.
    fireEvent.click(await screen.findByRole("button", { name: /15/ }))
    expect(onSetDeadline).toHaveBeenCalledWith(
      expect.objectContaining({ id: "t1" }),
      expect.stringMatching(/^\d{4}-\d{2}-15$/)
    )
  })

  it("offers the assignee a new version from the Revisions cell, and only them", async () => {
    const mine = { ...task("t1", WAITING), assigneeId: "u1" }
    const media = { t1: { taskId: "t1", latestVersion: 2, openFeedbackCount: 0 } } as unknown as ProjectTaskListProps["media"]
    const { unmount } = render(
      <ProjectTaskList {...props({ tasks: [mine], media, currentUserId: "u1", columns: ["revisions"] })} />
    )
    fireEvent.click(screen.getByLabelText("Version 2 — revisions"))
    const upload = await screen.findByRole("menuitem", { name: /Upload V3/ })
    expect(upload).not.toHaveAttribute("aria-disabled", "true")
    expect(upload.closest("a") ?? upload).toHaveAttribute("href", "/tasks/t1/review")
    unmount()

    render(<ProjectTaskList {...props({ tasks: [mine], media, currentUserId: "someone-else", columns: ["revisions"] })} />)
    fireEvent.click(screen.getByLabelText("Version 2 — revisions"))
    expect(await screen.findByRole("menuitem", { name: /Upload V3/ })).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("Only the task's assignee can upload a version.")).toBeInTheDocument()
  })

  it("lays out every stage for a new project that has no tasks yet", () => {
    render(<ProjectTaskList {...props({ tasks: [], projectHasTasks: false })} />)
    expect(screen.queryByText("No tasks match.")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Collapse Waiting to assign")).toBeInTheDocument()
    expect(screen.getByLabelText("Collapse Completed")).toBeInTheDocument()
    expect(screen.getByText("Everything here has an owner.")).toBeInTheDocument()
  })
})
