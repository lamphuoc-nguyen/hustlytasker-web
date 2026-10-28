import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { TaskResponse } from "@/lib/api"
import { ApiError, getTask, startTask } from "@/lib/api"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import { toast } from "@/components/ui/toast"
import StartTaskGate, { START_GATE_COPY, TaskStartContext, useTaskStart } from "./start-task-gate"
import TaskGuidedActions from "./task-guided-actions"
import { STATUS_ASSIGNED, STATUS_IN_PROGRESS } from "./task-flow-rules"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  startTask: vi.fn(),
  submitTask: vi.fn(),
  getTask: vi.fn(),
}))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

const ASSIGNED = STATUS_ASSIGNED
const IN_PROGRESS = STATUS_IN_PROGRESS

/** A task as the server sends it to a gated editor: the name, people, deadline and status — no content. */
function lockedTask(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    id: "task-1",
    workspaceId: "ws",
    title: "Launch teaser",
    kind: "MEDIA",
    status: ASSIGNED,
    version: 4,
    clientId: null,
    deadline: "2026-11-02T18:00:00",
    assigneeId: "editor",
    managerId: "owner",
    notesEn: null,
    notesVi: null,
    resourceItems: [],
    contentLocked: true,
    ...overrides,
  } as TaskResponse
}

const members = [
  { userId: "owner", displayName: "Mia Tran", username: "mia", avatarUrl: null },
  { userId: "editor", displayName: "Leo", username: "leo", avatarUrl: null },
] as never

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.mocked(startTask).mockReset()
  vi.mocked(getTask).mockReset()
  vi.mocked(toast.add).mockReset()
})

describe("StartTaskGate", () => {
  it("shows the Start card with the task's name, deadline and manager over an inert placeholder with no task data", () => {
    const { container } = render(<StartTaskGate task={lockedTask()} members={members} currentUserId="editor" />)

    const card = screen.getByRole("region", { name: "Start task" })
    expect(within(card).getByText("Launch teaser")).toBeInTheDocument()
    expect(within(card).getByText("No project")).toBeInTheDocument()
    expect(within(card).getByText("2 Nov 2026, 18:00")).toBeInTheDocument()
    expect(within(card).getByText("Mia Tran")).toBeInTheDocument()
    expect(within(card).getByText(START_GATE_COPY)).toBeInTheDocument()
    expect(within(card).getByRole("button", { name: "Start" })).toBeEnabled()

    const placeholder = container.querySelector('[data-slot="start-task-gate-placeholder"]') as HTMLElement
    expect(placeholder).toHaveAttribute("inert")
    expect(placeholder).toHaveAttribute("aria-hidden", "true")
    // Nothing of the task behind the glass, and nothing to tab to, follow or read out.
    expect(placeholder.textContent).toBe("")
    expect(placeholder.querySelectorAll("a, button, input, textarea, [tabindex]")).toHaveLength(0)
    expect(within(placeholder).queryByText("Launch teaser")).not.toBeInTheDocument()
  })

  it("keeps the inert placeholder out of the tab order", () => {
    const { container } = render(<StartTaskGate task={lockedTask()} members={members} />)
    const placeholder = container.querySelector('[data-slot="start-task-gate-placeholder"]') as HTMLElement
    // jsdom has no inert focus rules: what the browser skips is what this test checks is there.
    expect((placeholder as HTMLElement & { inert?: boolean }).inert ?? placeholder.hasAttribute("inert")).toBe(true)
    const focusable = Array.from(container.querySelectorAll<HTMLElement>("button, a[href], [tabindex]"))
    expect(focusable.every((element) => !placeholder.contains(element))).toBe(true)
    expect(focusable.map((element) => element.textContent)).toEqual(["Start"])
  })

  it("starts once, says Started, nudges the lists and hands the started task over", async () => {
    const started = lockedTask({ status: IN_PROGRESS, contentLocked: false, notesEn: "<p>Brief</p>" })
    vi.mocked(startTask).mockResolvedValue(ok(started))
    const onStarted = vi.fn()
    const listsChanged = vi.fn()
    window.addEventListener(TASKS_CHANGED_EVENT, listsChanged)

    render(<StartTaskGate task={lockedTask()} members={members} onStarted={onStarted} />)
    fireEvent.click(screen.getByRole("button", { name: "Start" }))

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(started))
    expect(startTask).toHaveBeenCalledWith("task-1", 4)
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Started" }))
    expect(listsChanged).toHaveBeenCalledOnce()
    window.removeEventListener(TASKS_CHANGED_EVENT, listsChanged)
  })

  it("sends one request for a double click, and is busy until the view has re-read the task", async () => {
    const request = deferred<Awaited<ReturnType<typeof startTask>>>()
    vi.mocked(startTask).mockReturnValue(request.promise)
    const reread = deferred<void>()
    const onStarted = vi.fn(() => reread.promise)

    render(<StartTaskGate task={lockedTask()} onStarted={onStarted} />)
    const button = screen.getByRole("button", { name: "Start" })
    fireEvent.click(button)
    fireEvent.click(button)
    fireEvent.click(button)

    expect(startTask).toHaveBeenCalledOnce()
    expect(screen.getByRole("button", { name: /Starting/ })).toBeDisabled()

    await act(async () => request.resolve(ok(lockedTask({ status: IN_PROGRESS, contentLocked: false }))))
    // Still busy while the view reads the task again.
    expect(onStarted).toHaveBeenCalledOnce()
    expect(screen.getByRole("button", { name: /Starting/ })).toBeDisabled()
    fireEvent.click(screen.getByRole("button", { name: /Starting/ }))
    expect(startTask).toHaveBeenCalledOnce()

    await act(async () => reread.resolve())
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled()
  })

  it("keeps the lock and says why inline when Start fails and the task is still locked", async () => {
    vi.mocked(startTask).mockRejectedValue(new ApiError(409, "Chỉ task Đã giao", 1546))
    vi.mocked(getTask).mockResolvedValue(ok(lockedTask()))
    const onStarted = vi.fn()

    render(<StartTaskGate task={lockedTask()} onStarted={onStarted} />)
    fireEvent.click(screen.getByRole("button", { name: "Start" }))

    const alert = await screen.findByRole("alert")
    expect(alert).toHaveTextContent("Only an Assigned task can be started.")
    expect(onStarted).not.toHaveBeenCalled()
    expect(screen.getByRole("region", { name: "Start task" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Start" })).toHaveAccessibleDescription("Only an Assigned task can be started.")
    expect(toast.add).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Started" }))
  })

  it("falls back to its own words when the failure has no known code (network)", async () => {
    vi.mocked(startTask).mockRejectedValue(new TypeError("Failed to fetch"))
    vi.mocked(getTask).mockRejectedValue(new TypeError("Failed to fetch"))
    render(<StartTaskGate task={lockedTask()} onStarted={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Start" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't start the task. Please try again.")
  })

  it("counts a refused Start as started when the task is no longer locked (started elsewhere)", async () => {
    const fresh = lockedTask({ status: IN_PROGRESS, contentLocked: false, version: 5 })
    vi.mocked(startTask).mockRejectedValue(new ApiError(409, "Chỉ task Đã giao", 1546))
    vi.mocked(getTask).mockResolvedValue(ok(fresh))
    const onStarted = vi.fn()

    render(<StartTaskGate task={lockedTask()} onStarted={onStarted} />)
    fireEvent.click(screen.getByRole("button", { name: "Start" }))

    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(fresh))
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})

/** A view that shows the Start panel and the top bar's guided Start together, as LockedTaskView does. */
function GateWithTopBar({ task, onStarted }: { task: TaskResponse; onStarted: (task: TaskResponse) => void }) {
  const controller = useTaskStart(task, onStarted)
  return (
    <TaskStartContext.Provider value={controller}>
      <header>
        <TaskGuidedActions task={task} viewer={{ userId: "editor", isAdmin: false }} onChanged={vi.fn()} />
      </header>
      <StartTaskGate task={task} />
    </TaskStartContext.Provider>
  )
}

describe("StartTaskGate with the top bar's Start", () => {
  it("is one action: either button sends the same single request, and both show busy", async () => {
    const request = deferred<Awaited<ReturnType<typeof startTask>>>()
    vi.mocked(startTask).mockReturnValue(request.promise)
    const onStarted = vi.fn()
    render(<GateWithTopBar task={lockedTask()} onStarted={onStarted} />)

    const [topBar, panel] = screen.getAllByRole("button", { name: "Start" })
    fireEvent.click(topBar)
    fireEvent.click(panel)
    expect(startTask).toHaveBeenCalledOnce()
    for (const button of screen.getAllByRole("button", { name: /Start/ })) expect(button).toBeDisabled()

    await act(async () => request.resolve(ok(lockedTask({ status: IN_PROGRESS, contentLocked: false }))))
    expect(onStarted).toHaveBeenCalledOnce()
    // One "Started", from the shared Start — not a second one from the top bar's own.
    expect(vi.mocked(toast.add).mock.calls.filter(([options]) => options.title === "Started")).toHaveLength(1)
  })

  it("shows a top-bar Start failure in the panel, not as a toast", async () => {
    vi.mocked(startTask).mockRejectedValue(new ApiError(409, "x", 1546))
    vi.mocked(getTask).mockResolvedValue(ok(lockedTask()))
    render(<GateWithTopBar task={lockedTask()} onStarted={vi.fn()} />)

    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "Start" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Only an Assigned task can be started.")
    expect(toast.add).not.toHaveBeenCalled()
  })
})
