import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getAssignableOutsiders, type TaskResponse } from "@/lib/api"
import { patchTaskProperties } from "@/lib/api/tasks"
import TaskPropertiesPanel from "./task-properties-panel"
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ byId: new Map() }) }))
vi.mock("@/lib/api", async load => ({ ...(await load<typeof import("@/lib/api")>()), getAssignableOutsiders: vi.fn() }))
vi.mock("@/lib/api/tasks", async load => ({ ...(await load<typeof import("@/lib/api/tasks")>()), patchTaskProperties: vi.fn() }))
vi.mock("@/lib/api/tags", () => ({ getMyTags: vi.fn(async () => ({ data: [] })), getTaskTags: vi.fn(async () => ({ data: [] })), setTaskTags: vi.fn() }))
const task = { id: "task", workspaceId: "ws", clientId: null, title: "A cut", kind: "MEDIA", version: 2, type: "Short form", propertySet: ["TASK_TYPE"], resourceItems: [] } as unknown as TaskResponse
function Harness({ editable = true, initial = task }: { editable?: boolean; initial?: TaskResponse }) {
  const [current, setCurrent] = useState(initial)
  return <><TaskPropertiesPanel task={current} canEdit={editable} members={[]} onTaskSaved={setCurrent} /><output data-testid="stored-type">{current.type}</output></>
}
beforeEach(() => vi.mocked(patchTaskProperties).mockReset())
describe("per-task property panel", () => {
  it("removes only presentation metadata and restores the retained value when re-added", async () => {
    vi.mocked(patchTaskProperties).mockResolvedValueOnce({ data: { ...task, propertySet: [] }, code: 200, message: "OK" })
      .mockResolvedValueOnce({ data: task, code: 200, message: "OK" })
    render(<Harness />)
    fireEvent.click(screen.getByRole("button", { name: "Remove Task type from this task" }))
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Task type" })).not.toBeInTheDocument())
    expect(screen.getByTestId("stored-type")).toHaveTextContent("Short form")
    expect(patchTaskProperties).toHaveBeenCalledWith("task", { remove: ["TASK_TYPE"] })
    fireEvent.click(screen.getByText("+ Add property"))
    fireEvent.click(screen.getByRole("button", { name: "Task type" }))
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Task type" })).toHaveValue("Short form"))
    expect(patchTaskProperties).toHaveBeenLastCalledWith("task", { add: ["TASK_TYPE"] })
  })
  it("offers the agency's other people for this task's folder when picking the assignee", async () => {
    vi.mocked(getAssignableOutsiders).mockResolvedValue({ code: 200, message: "OK", data: [{ userId: "nam", username: "nam", displayName: "Nam Pham", avatarUrl: null }] })
    render(<Harness initial={{ ...task, propertySet: ["ASSIGNEE"], assigneeId: null } as TaskResponse} />)
    fireEvent.click(screen.getAllByRole("combobox").find(element => element.textContent?.includes("No assignee"))!)
    expect(await screen.findByRole("option", { name: /Nam Pham/ })).toBeInTheDocument()
    expect(getAssignableOutsiders).toHaveBeenCalledWith("ws")
  })
  it("readers cannot add, remove, or edit task properties", () => {
    render(<Harness editable={false} />)
    expect(screen.queryByText("+ Add property")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /remove/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
    expect(patchTaskProperties).not.toHaveBeenCalled()
  })
  it("keeps an empty explicit selection empty instead of rendering the legacy full view", () => {
    render(<Harness editable={false} initial={{ ...task, propertySet: [] }} />)
    expect(screen.queryByText("Task type")).not.toBeInTheDocument()
    expect(screen.queryByText("Pricing")).not.toBeInTheDocument()
  })
})
