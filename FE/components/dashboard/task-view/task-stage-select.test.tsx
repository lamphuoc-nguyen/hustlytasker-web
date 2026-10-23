import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { updateTaskStatus, type TaskResponse } from "@/lib/api"
import { BOARD_COLUMNS, COLUMN_TITLES } from "@/lib/task-status"
import TaskStageSelect, { LOCKED_HINT, TaskTurnContext } from "./task-stage-select"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  updateTaskStatus: vi.fn(),
}))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))
vi.mock("./new-deadline-dialog", () => ({ default: () => null }))

const IN_PROGRESS = "Đang thực hiện"
const OVERDUE = "Quá hạn"
const A6 = "Đã nhận feedback (khách)"

function stage(status: string, version = 3) {
  return { id: "task-1", status, version }
}

function chip() {
  return document.querySelector<HTMLElement>('[data-slot="status-chip"]')!
}

beforeEach(() => vi.clearAllMocks())

describe("TaskStageSelect — the read-only pill (D9)", () => {
  it("shows the exact status and who acts next as visible text, never a hover title", () => {
    render(<TaskStageSelect task={stage(A6)} canEdit={false} turn="with you" onChanged={vi.fn()} />)
    // The exact status, not the stage it rolls up into ("Client Approval").
    expect(chip()).toHaveTextContent("Client requested changes · with you")
    expect(chip()).toBeVisible()
    expect(screen.queryByText("Client Approval")).not.toBeInTheDocument()
    expect(document.querySelector("[title]")).toBeNull()
    // Read as one phrase by a screen reader.
    expect(chip().parentElement).toHaveTextContent("Status: Client requested changes · with you")
  })

  it("Overdue reads Overdue, not the In Progress stage it sits under", () => {
    render(<TaskStageSelect task={stage(OVERDUE)} canEdit={false} turn="with Mia" onChanged={vi.fn()} />)
    expect(chip()).toHaveTextContent("Overdue · with Mia")
  })

  it("takes the turn from the task header when no turn is passed; null shows the status alone", () => {
    const view = render(
      <TaskTurnContext.Provider value="with Linh">
        <TaskStageSelect task={stage(IN_PROGRESS)} canEdit={false} onChanged={vi.fn()} />
      </TaskTurnContext.Provider>
    )
    expect(chip()).toHaveTextContent("In progress · with Linh")

    view.rerender(
      <TaskTurnContext.Provider value="with Linh">
        <TaskStageSelect task={stage(IN_PROGRESS)} canEdit={false} turn={null} onChanged={vi.fn()} />
      </TaskTurnContext.Provider>
    )
    expect(chip()).toHaveTextContent(/^In progress$/)
  })

  it("outside a header and with no turn, the status alone; an unknown status shows its raw text", () => {
    const view = render(<TaskStageSelect task={stage(IN_PROGRESS)} canEdit={false} onChanged={vi.fn()} />)
    expect(chip()).toHaveTextContent(/^In progress$/)
    view.rerender(<TaskStageSelect task={stage("Something new")} canEdit={false} onChanged={vi.fn()} />)
    expect(chip()).toHaveTextContent("Something new")
  })

  it("is at least 12 px", () => {
    render(<TaskStageSelect task={stage(IN_PROGRESS)} canEdit={false} turn="with you" onChanged={vi.fn()} />)
    expect(chip()).toHaveClass("text-sm")
    expect(chip().className).not.toMatch(/text-\[(9|10|11)px\]/)
  })
})

describe("TaskStageSelect — a board manager's menu", () => {
  function trigger() {
    return screen.getByRole("button", { name: /^Status: / })
  }

  it("the trigger wears the chip: exact status and turn as visible text, no hover title", () => {
    render(<TaskStageSelect task={stage(OVERDUE)} canEdit turn="with you" onChanged={vi.fn()} />)
    expect(trigger()).toHaveTextContent("Overdue · with you")
    expect(trigger()).toHaveAccessibleName("Status: Overdue · with you. Change stage")
    expect(trigger()).not.toHaveAttribute("title")
    // The stage hue of In Progress, where Overdue sits.
    expect(trigger()).toHaveAttribute("data-stage", "inProgress")
    expect(trigger()).toHaveClass("text-sm")
  })

  it("lists the same seven stages, and the locked ones say why in visible text", async () => {
    render(<TaskStageSelect task={stage(OVERDUE)} canEdit turn={null} onChanged={vi.fn()} />)
    fireEvent.click(trigger())
    const items = await screen.findAllByRole("menuitem")
    expect(items.map((item) => within(item).getAllByText(/.+/)[0].textContent)).toEqual(
      BOARD_COLUMNS.map((column) => COLUMN_TITLES[column])
    )
    for (const column of ["supervisor", "client", "posted"] as const) {
      const item = items[BOARD_COLUMNS.indexOf(column)]
      expect(item).toHaveAttribute("aria-disabled", "true")
      const reason = within(item).getByText(LOCKED_HINT[column]!)
      expect(reason).toBeVisible()
      expect(reason).toHaveClass("text-xs")
      expect(item).not.toHaveAttribute("title")
    }
    // Overdue → In Progress puts it back into the flow; that stays said in the item.
    expect(within(items[BOARD_COLUMNS.indexOf("inProgress")]).getByText("Back into the flow (In progress)")).toBeVisible()
    expect(LOCKED_HINT).toEqual({
      supervisor: "Submit the cut for review",
      client: "Send the cut to the client",
      posted: "Not tracked yet",
    })
  })

  it("moves exactly as before: a plain stage writes its status", async () => {
    const onChanged = vi.fn()
    vi.mocked(updateTaskStatus).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { id: "task-1", status: "Revision", version: 4, deadlinePassed: false } as TaskResponse,
    })
    render(<TaskStageSelect task={stage(IN_PROGRESS)} canEdit turn={null} onChanged={onChanged} />)
    fireEvent.click(trigger())
    fireEvent.click(await screen.findByRole("menuitem", { name: /In Revisions/ }))
    await waitFor(() => expect(updateTaskStatus).toHaveBeenCalledWith("task-1", { status: "Revision", version: 3 }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it("a locked stage writes nothing", async () => {
    render(<TaskStageSelect task={stage(IN_PROGRESS)} canEdit turn={null} onChanged={vi.fn()} />)
    fireEvent.click(trigger())
    fireEvent.click(await screen.findByRole("menuitem", { name: /Client Approval/ }))
    expect(updateTaskStatus).not.toHaveBeenCalled()
  })
})
