import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { updateTask, type TaskResponse } from "@/lib/api"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import TaskViewHeader from "./task-view-header"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/api", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/api")>(), updateTask: vi.fn(), updateTaskStatus: vi.fn(), restoreCancelledTask: vi.fn() }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => ({ workspaceRole: "OWNER", workspaceId: "september" }) }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "owner" } }) }))
vi.mock("@/lib/hooks/use-theme", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))
vi.mock("./task-guided-actions", () => ({ default: () => null }))
vi.mock("./task-status-history", () => ({ default: () => null }))
vi.mock("./new-deadline-dialog", () => ({ default: () => null }))

const task = { id: "task-a", title: "Old title", version: 0, status: "Đang đợi giao", clientId: null } as TaskResponse
beforeEach(() => vi.clearAllMocks())

it("links back to the reviewed task's October project when Global last selected September", () => {
  window.history.replaceState(null, "", "/dashboard/tasks?task=task-a")
  render(
    <TaskViewHeader
      task={{ ...task, clientId: 1002, workspaceId: "october" }}
      projectName="October only"
      canRename={false}
      onClose={vi.fn()}
      onRenamed={vi.fn()}
    />
  )
  expect(screen.getByRole("link", { name: "October only" })).toHaveAttribute(
    "href", "/dashboard/projects/1002?folderScope=october"
  )
})

it("refreshes the underlying board when rename finishes after the task overlay closed", async () => {
  let finish!: (value: Awaited<ReturnType<typeof updateTask>>) => void
  vi.mocked(updateTask).mockImplementation(() => new Promise(resolve => { finish = resolve }))
  const changed = vi.fn()
  window.addEventListener(TASKS_CHANGED_EVENT, changed)
  const view = render(<TaskViewHeader task={task} projectName={null} canRename onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Old title" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "New title" } })
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Task name" }), { key: "Enter" })
  expect(changed).not.toHaveBeenCalled()
  view.unmount()
  await act(async () => finish({ code: 200, message: "Success", data: { ...task, title: "New title", version: 1 } }))
  expect(changed).toHaveBeenCalledOnce()
  window.removeEventListener(TASKS_CHANGED_EVENT, changed)
})

it("retains the rename draft and does not announce a change when the write fails", async () => {
  vi.mocked(updateTask).mockRejectedValue(new Error("Offline"))
  const changed = vi.fn()
  window.addEventListener(TASKS_CHANGED_EVENT, changed)
  render(<TaskViewHeader task={task} projectName={null} canRename onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Old title" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Task name" }), { target: { value: "Keep this draft" } })
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Task name" }), { key: "Enter" })
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Task name" })).not.toHaveAttribute("readonly"))
  expect(screen.getByRole("textbox", { name: "Task name" })).toHaveValue("Keep this draft")
  expect(changed).not.toHaveBeenCalled()
  window.removeEventListener(TASKS_CHANGED_EVENT, changed)
})

it("Status history: what the sheet lists waits behind the (?) after its title; the task's name stays", async () => {
  render(<TaskViewHeader task={task} projectName={null} canRename={false} onClose={vi.fn()} onRenamed={vi.fn()} />)
  fireEvent.click(screen.getByRole("button", { name: "Task actions" }))
  fireEvent.click(await screen.findByRole("menuitem", { name: "Status history" }))

  const sheet = await screen.findByRole("dialog", { name: "Status history" })
  const help =
    "Every status change and every automation that was skipped, newest first. Times are Vietnam time. Only your team sees this."
  expect(within(sheet).getByRole("button", { name: "About Status history" })).toHaveAccessibleDescription(help)
  expect(within(sheet).getByText(help)).not.toBeVisible()
  expect(within(sheet).getByText("Old title")).toBeVisible()
})
