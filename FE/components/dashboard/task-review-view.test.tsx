import { act, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { ReactNode } from "react"
import { getMyAccess, getTask, type MyAccessResponse, type TaskResponse } from "@/lib/api"
import { ACCESS_DENIED_EVENT } from "@/lib/api/client"
import TaskReviewView from "./task-review-view"

vi.mock("@/lib/api", () => ({ getTask: vi.fn(), getMyAccess: vi.fn() }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ loading: false, workspaceId: "oct", workspaces: [{ id: "oct", myRole: "OWNER" }, { id: "sep", myRole: "OWNER" }] }),
  ActiveFolderProvider: ({ folder, access, children }: { folder: { id: string; myRole: string }; access: MyAccessResponse; children: ReactNode }) => <section aria-label="Review source" data-folder={folder.id} data-role={folder.myRole} data-access={access.role}>{children}</section>,
}))
vi.mock("@/components/dashboard/video-review-view", () => ({ default: () => <p>Video review</p> }))
vi.mock("@/lib/hooks/use-client-tree", () => ({ ClientTreeProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock("@/components/dashboard/review/document-review-view", () => ({ default: () => <p>Document review</p> }))
// The start gate's view reads the top bar's own data; these tests are about the source folder.
vi.mock("@/components/dashboard/task-view/locked-task-view", () => ({ default: () => <p>Start task</p> }))
const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getTask).mockResolvedValue(ok({ id: "task", workspaceId: "sep", kind: "MEDIA" } as TaskResponse))
  vi.mocked(getMyAccess).mockResolvedValue(ok({ role: "MEMBER", permissions: {} } as MyAccessResponse))
})
it("opens review with the task's source folder and freshly resolved role, not the last selected month", async () => {
  render(<TaskReviewView taskId="task" />)
  await screen.findByText("Video review")
  expect(getMyAccess).toHaveBeenCalledWith("sep")
  expect(screen.getByLabelText("Review source")).toHaveAttribute("data-folder", "sep")
  expect(screen.getByLabelText("Review source")).toHaveAttribute("data-role", "MEMBER")
})
it("uses the same source scope for document tasks", async () => {
  vi.mocked(getTask).mockResolvedValue(ok({ id: "task", workspaceId: "sep", kind: "DOCUMENT" } as TaskResponse))
  render(<TaskReviewView taskId="task" />)
  await screen.findByText("Document review")
  expect(screen.getByLabelText("Review source")).toHaveAttribute("data-folder", "sep")
})
it("closes readable task content on a denial and does not recursively retry the denied route", async () => {
  render(<TaskReviewView taskId="task" />)
  await screen.findByText("Video review")
  act(() => window.dispatchEvent(new CustomEvent(ACCESS_DENIED_EVENT)))
  expect(screen.queryByText("Video review")).not.toBeInTheDocument()
  expect(screen.getByRole("alert")).toHaveTextContent("access changed")
  expect(getTask).toHaveBeenCalledOnce()
})
it("fails closed instead of falling through to video review when the task cannot be read", async () => {
  vi.mocked(getTask).mockRejectedValue(new Error("Denied"))
  render(<TaskReviewView taskId="task" />)
  await screen.findByRole("alert")
  expect(screen.queryByText("Video review")).not.toBeInTheDocument()
  expect(getMyAccess).not.toHaveBeenCalled()
})
it("ignores a previous task response that arrives after a new task was opened", async () => {
  let resolve!: (value: Awaited<ReturnType<typeof getTask>>) => void
  vi.mocked(getTask).mockReturnValueOnce(new Promise(finish => { resolve = finish }))
  const { rerender } = render(<TaskReviewView taskId="old" />)
  rerender(<TaskReviewView taskId="new" />)
  await screen.findByText("Video review")
  await act(async () => resolve(ok({ id: "old", workspaceId: "oct", kind: "DOCUMENT" } as TaskResponse)))
  await waitFor(() => expect(screen.getByLabelText("Review source")).toHaveAttribute("data-folder", "sep"))
  expect(screen.queryByText("Document review")).not.toBeInTheDocument()
})
