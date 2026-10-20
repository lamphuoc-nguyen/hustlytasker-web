import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { updateTask } from "@/lib/api"
import type { ApiResponse, TaskResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import TaskManagerField, {
  DEMOTED_MANAGER_HINT,
  managedByLabel,
  NO_MANAGER_HINT,
} from "@/components/dashboard/task/task-manager-field"

vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/lib/api/tasks", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api/tasks")>()), getTaskColumns: vi.fn(async () => ({ data: { columns: [], values: [] }, code: 200, message: "OK" })) }))
vi.mock("@/lib/api/tags", () => ({ getMyTags: vi.fn(async () => ({ data: [] })), getTaskTags: vi.fn(async () => ({ data: [] })), setTaskTags: vi.fn() }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  // listPayrollPeriods: the Instructions panel's Period field (round C) reads the period list — never the network here.
  return { ...actual, updateTask: vi.fn(), getTask: vi.fn(), listPayrollPeriods: vi.fn(() => new Promise(() => {})) }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "u-owner", role: "OWNER", username: "qa-owner", displayName: "QA Owner", avatarUrl: null },
  { userId: "u-admin", role: "ADMIN", username: "qa-admin", displayName: "QA Admin", avatarUrl: null },
  { userId: "u-editor", role: "MEMBER", username: "qa-editor", displayName: "QA Editor", avatarUrl: null },
] as WorkspaceMemberRow[]

function task(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    id: "task-1",
    title: "QA task",
    version: 3,
    workspaceId: "ws-1",
    managerId: null,
    assigneeId: "u-editor",
    notesEn: null,
    notesVi: null,
    references: null,
    resources: null,
    fileLink: null,
    collectFilesLink: null,
    ...overrides,
  } as TaskResponse
}

/** Keeps the task the way a page does: the update's answer replaces it. */
function Harness({ initial, canEdit = true }: { initial: TaskResponse; canEdit?: boolean }) {
  const [current, setCurrent] = useState(initial)
  return (
    <>
      <TaskManagerField task={current} members={MEMBERS} canEdit={canEdit} currentUserId="u-owner" onTaskSaved={setCurrent} />
      <output data-testid="version">{current.version}</output>
    </>
  )
}

/** Opens the picker and returns the option list's names. */
async function openPicker() {
  fireEvent.click(screen.getByRole("combobox"))
  const list = await screen.findByRole("listbox")
  return list
}

beforeEach(() => {
  vi.mocked(updateTask).mockReset()
})

describe("TaskManagerField (QA VQ-16)", () => {
  it("shows the Manager's name to everyone", () => {
    render(<Harness initial={task({ managerId: "u-admin" })} canEdit={false} />)
    const section = screen.getByRole("region", { name: "Manager" })
    expect(within(section).getByText("QA Admin")).toBeInTheDocument()
    expect(within(section).queryByText(NO_MANAGER_HINT)).not.toBeInTheDocument()
    expect(within(section).queryByRole("button", { name: "About Manager" })).not.toBeInTheDocument()
    expect(within(section).queryByRole("combobox")).not.toBeInTheDocument()
  })

  it("says \"No manager\", with where notices go instead behind the (?) after the title", () => {
    render(<Harness initial={task()} canEdit={false} />)
    const section = screen.getByRole("region", { name: "Manager" })
    expect(within(section).getByText("No manager")).toBeVisible()
    expect(within(section).getByRole("button", { name: "About Manager" })).toHaveAccessibleDescription(NO_MANAGER_HINT)
    // Only the (?)'s hidden description holds it — not printed under the field.
    expect(within(section).getByText(NO_MANAGER_HINT)).not.toBeVisible()
  })

  it("admins pick from the workspace's owners and admins only — the wizard's list", async () => {
    render(<Harness initial={task()} />)
    expect(screen.getByRole("combobox")).toHaveTextContent("No manager")
    const list = await openPicker()
    expect(within(list).getByRole("option", { name: /QA Owner/ })).toBeInTheDocument()
    expect(within(list).getByRole("option", { name: /QA Admin/ })).toBeInTheDocument()
    expect(within(list).queryByRole("option", { name: /QA Editor/ })).not.toBeInTheDocument()
  })

  it("saves a new Manager through the task's update call, with the task's version", async () => {
    vi.mocked(updateTask).mockResolvedValue(ok(task({ managerId: "u-admin", version: 4 })))
    render(<Harness initial={task()} />)

    const list = await openPicker()
    fireEvent.click(within(list).getByRole("option", { name: /QA Admin/ }))

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("task-1", { managerId: "u-admin", version: 3 }))
    await waitFor(() => expect(screen.getByTestId("version")).toHaveTextContent("4"))
    expect(screen.getByRole("combobox")).toHaveTextContent("QA Admin")
    expect(screen.queryByText(NO_MANAGER_HINT)).not.toBeInTheDocument()
  })

  it("clears the Manager with an empty id (absent would keep it)", async () => {
    vi.mocked(updateTask).mockResolvedValue(ok(task({ managerId: null, version: 4 })))
    render(<Harness initial={task({ managerId: "u-admin" })} />)

    const list = await openPicker()
    fireEvent.click(within(list).getByRole("option", { name: /No manager/ }))

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith("task-1", { managerId: "", version: 3 }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "About Manager" })).toHaveAccessibleDescription(NO_MANAGER_HINT)
    )
  })

  it("picking the current Manager again sends nothing", async () => {
    render(<Harness initial={task({ managerId: "u-admin" })} />)
    const list = await openPicker()
    fireEvent.click(within(list).getByRole("option", { name: /QA Admin/ }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(updateTask).not.toHaveBeenCalled()
  })

  it("explains 1595 in English when the pick is refused", async () => {
    vi.mocked(updateTask).mockRejectedValue(
      new ApiError(400, "Manager phải là OWNER hoặc ADMIN đang hoạt động của workspace này", 1595),
    )
    render(<Harness initial={task()} />)

    const list = await openPicker()
    fireEvent.click(within(list).getByRole("option", { name: /QA Owner/ }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The chosen manager isn't an owner or admin of this workspace any more. Pick another manager.",
    )
    expect(screen.getByTestId("version")).toHaveTextContent("3")
  })

  it("keeps showing a Manager whose role changed since, and says when the Manager left", async () => {
    const { unmount } = render(<Harness initial={task({ managerId: "u-editor" })} />)
    expect(screen.getByRole("combobox")).toHaveTextContent("QA Editor")
    // The server no longer counts them (TaskManagerResolver): the field says where the notices go instead.
    expect(screen.getByText(`${DEMOTED_MANAGER_HINT} Pick another one.`)).toBeInTheDocument()
    unmount()

    const reader = render(<Harness initial={task({ managerId: "u-editor" })} canEdit={false} />)
    expect(screen.getByText(DEMOTED_MANAGER_HINT)).toBeInTheDocument()
    reader.unmount()

    const fine = render(<Harness initial={task({ managerId: "u-admin" })} />)
    expect(screen.queryByText(DEMOTED_MANAGER_HINT, { exact: false })).not.toBeInTheDocument()
    fine.unmount()

    render(<Harness initial={task({ managerId: "u-gone" })} />)
    expect(screen.getByText("The Manager left this workspace. Pick another one.")).toBeInTheDocument()
  })
})

describe("managedByLabel", () => {
  it("names the Manager for a header's summary line, and nothing without one", () => {
    expect(managedByLabel(task({ managerId: "u-owner" }), MEMBERS)).toBe("Managed by QA Owner")
    expect(managedByLabel(task(), MEMBERS)).toBeNull()
    expect(managedByLabel(null, MEMBERS)).toBeNull()
    expect(managedByLabel(task({ managerId: "u-owner" }), [])).toBeNull()
  })
})

describe("the Instructions panel keeps notes without task properties", () => {
  it("for a reader, with the name", () => {
    render(
      <ReviewInstructions
        task={task({ managerId: "u-owner", notesEn: "<p>QA notes</p>" })}
        canEdit={false}
        onTaskSaved={() => {}}
      />,
    )
    expect(screen.queryByRole("region", { name: "Manager" })).not.toBeInTheDocument()
    expect(screen.getByText("QA notes")).toBeInTheDocument()
    // The panel's one-line subtitle waits behind the (?) after its title.
    expect(screen.getByRole("heading", { name: "Task instructions" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Task instructions" })).toHaveAccessibleDescription("Notes for this task.")
    expect(screen.getByText("Notes for this task.")).not.toBeVisible()
  })
})
