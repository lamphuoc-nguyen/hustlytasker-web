import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { getMyAccess, getTask, type MyAccessResponse, type TaskResponse } from "@/lib/api"
import { TASK_START_REQUIRED_EVENT } from "@/lib/api/client"
import TaskReviewView from "./task-review-view"

vi.mock("@/lib/api", () => ({ getTask: vi.fn(), getMyAccess: vi.fn() }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ loading: false, workspaceId: "ws", workspaces: [{ id: "ws", myRole: "MEMBER" }] }),
  ActiveFolderProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ ClientTreeProvider: ({ children }: { children: ReactNode }) => children }))
// The review screens stand in for all task content (brief, links, project file, instructions, comments).
vi.mock("@/components/dashboard/video-review-view", () => ({
  default: ({ onContentLocked }: { onContentLocked?: (task: TaskResponse) => void }) => (
    <div>
      <p>Video review content</p>
      <button type="button" onClick={() => onContentLocked?.(locked)}>Re-read comes back locked</button>
    </div>
  ),
}))
vi.mock("@/components/dashboard/review/document-review-view", () => ({ default: () => <p>Document review content</p> }))
vi.mock("@/components/dashboard/task-view/locked-task-view", () => ({
  default: ({ task, onStarted }: { task: TaskResponse; onStarted: (task: TaskResponse) => void }) => (
    <section aria-label="Start task">
      <p>{task.title}</p>
      <button type="button" onClick={() => onStarted({ ...task, contentLocked: false, status: "Đang thực hiện", version: 5 })}>
        Start
      </button>
    </section>
  ),
}))

const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })
const locked = { id: "task", workspaceId: "ws", kind: "MEDIA", title: "Launch teaser", status: "Nhận task", version: 4, contentLocked: true } as TaskResponse
const open = { ...locked, contentLocked: false, status: "Đang thực hiện", version: 5 } as TaskResponse

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getMyAccess).mockResolvedValue(ok({ role: "MEMBER", permissions: {} } as MyAccessResponse))
})

describe("TaskReviewView — start gate", () => {
  it("shows the Start panel and never mounts the review screen for a locked task", async () => {
    vi.mocked(getTask).mockResolvedValue(ok(locked))
    render(<TaskReviewView taskId="task" variant="overlay" />)
    // The neutral loading state first — no content from anywhere.
    expect(screen.getByText("Loading…")).toBeInTheDocument()
    expect(await screen.findByRole("region", { name: "Start task" })).toHaveTextContent("Launch teaser")
    expect(screen.queryByText("Video review content")).not.toBeInTheDocument()
  })

  it("opens the content after Start and reads the task again", async () => {
    vi.mocked(getTask).mockResolvedValueOnce(ok(locked)).mockResolvedValue(ok(open))
    render(<TaskReviewView taskId="task" variant="overlay" />)
    fireEvent.click(await screen.findByRole("button", { name: "Start" }))

    expect(await screen.findByText("Video review content")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Start task" })).not.toBeInTheDocument()
    await waitFor(() => expect(getTask).toHaveBeenCalledTimes(2))
  })

  it("lets the lock win when a review screen's re-read comes back locked", async () => {
    vi.mocked(getTask).mockResolvedValue(ok(open))
    render(<TaskReviewView taskId="task" variant="overlay" />)
    fireEvent.click(await screen.findByRole("button", { name: "Re-read comes back locked" }))

    expect(screen.getByRole("region", { name: "Start task" })).toBeInTheDocument()
    expect(screen.queryByText("Video review content")).not.toBeInTheDocument()
  })

  it("re-reads the task when one of its content requests answers 1550, and shows the Start panel", async () => {
    vi.mocked(getTask).mockResolvedValueOnce(ok(open)).mockResolvedValue(ok(locked))
    render(<TaskReviewView taskId="task" variant="overlay" />)
    await screen.findByText("Video review content")

    // Another task's refusal is not this one's.
    act(() => window.dispatchEvent(new CustomEvent(TASK_START_REQUIRED_EVENT, { detail: { taskId: "other" } })))
    expect(getTask).toHaveBeenCalledOnce()

    act(() => window.dispatchEvent(new CustomEvent(TASK_START_REQUIRED_EVENT, { detail: { taskId: "task" } })))
    expect(await screen.findByRole("region", { name: "Start task" })).toBeInTheDocument()
    expect(screen.queryByText("Video review content")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("is exactly today's view when the task isn't locked", async () => {
    vi.mocked(getTask).mockResolvedValue(ok({ ...open, contentLocked: undefined } as TaskResponse))
    render(<TaskReviewView taskId="task" variant="overlay" />)
    expect(await screen.findByText("Video review content")).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Start task" })).not.toBeInTheDocument()
  })
})
