import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { TaskListItemResponse, TaskResponse } from "@/lib/api"
import { ApiError, duplicateTask } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { DUPLICATE_KEYS, useDuplicateTask, type UseDuplicateTaskOptions } from "./duplicate-task-dialog"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  duplicateTask: vi.fn(),
}))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

/** A source with something in every field the dialog previews. */
function source(extra: Partial<TaskListItemResponse> = {}): TaskListItemResponse {
  return {
    id: "src-1",
    title: "Spring reel",
    status: "Đang thực hiện",
    type: "Short form",
    kind: "MEDIA",
    // V103: 17:00 in Vietnam on 29 Oct (the preview shows it in the viewer's zone).
    deadline: "2026-10-29T10:00:00Z",
    deadlineAllDay: false,
    deadlineTimeZone: "Asia/Ho_Chi_Minh",
    deadlineDate: "2026-10-29",
    assigneeId: "ed-1",
    managerId: "mgr-1",
    clientId: 10,
    projectFolderId: null,
    workspaceId: "ws-1",
    payrollPeriodId: "p-1",
    payrollPeriodName: "October",
    jobPriceUSD: 54,
    profitVND: null,
    wageVND: 500000,
    clientCurrency: "USD",
    clientPrice: 54,
    exchangeRate: 25000,
    editorCurrency: "VND",
    editorAmount: 500000,
    isArchived: false,
    version: 3,
    rawFootageUrl: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    notesEn: "<p>Keep the logo</p>",
    resourceItems: [
      { id: "r1", taskId: "src-1", sortOrder: 0, slot: "REFERENCES", kind: "URL", url: "https://example.com", available: true },
      { id: "r2", taskId: "src-1", sortOrder: 1, slot: "BROLLS", kind: "FILE", resourceFileId: "f1", available: true },
    ],
    tags: [{ id: "t1", name: "Promo", createdAt: "2026-10-01T00:00:00Z" }],
    ...extra,
  }
}

const NAMES: Record<string, string> = { "mgr-1": "Test User", "ed-1": "Dang" }

function Harness({ task, ...options }: Partial<UseDuplicateTaskOptions> & { task: TaskListItemResponse }) {
  const duplicate = useDuplicateTask({
    canViewMoneyOf: () => true,
    memberNameOf: (_task, userId) => NAMES[userId] ?? null,
    onDuplicated: vi.fn(),
    ...options,
  })
  return (
    <>
      <button onClick={() => duplicate.ask(task)}>Duplicate row</button>
      {duplicate.dialog}
    </>
  )
}

async function openDialog(props: Partial<UseDuplicateTaskOptions> & { task?: TaskListItemResponse } = {}) {
  render(<Harness task={props.task ?? source()} {...props} />)
  fireEvent.click(screen.getByText("Duplicate row"))
  return within(await screen.findByRole("dialog"))
}

/** A checkbox by its option's name — its label reads "Deadline · Oct 29", "Tags · Empty", or just "Notes". */
const named = (name: string) => (accessibleName: string) =>
  accessibleName === name || accessibleName.startsWith(`${name} · `)
const box = (dialog: ReturnType<typeof within>, name: string) => dialog.getByRole("checkbox", { name: named(name) })
const optionRow = (key: string) => document.querySelector(`[data-option="${key}"]`) as HTMLElement

beforeEach(() => {
  vi.mocked(duplicateTask).mockReset()
  vi.mocked(toast.add).mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("Duplicate task dialog", () => {
  it("ticks everything but the Assignee, and names the copy", async () => {
    const dialog = await openDialog()
    expect(dialog.getByText("Duplicate task")).toBeInTheDocument()
    expect(dialog.getByLabelText("Title")).toHaveValue("Copy of Spring reel")
    for (const name of ["Notes", "Links & references", "Files", "Type", "Deadline", "Tags", "Custom properties", "Payroll period", "Manager", "Client price", "Editor pay"]) {
      expect(box(dialog, name)).toHaveAttribute("aria-checked", "true")
    }
    expect(box(dialog, "Assignee")).toHaveAttribute("aria-checked", "false")
    // A video has no Document to copy, and only a parent has subtasks.
    expect(dialog.queryByRole("checkbox", { name: named("Document") })).not.toBeInTheDocument()
    expect(dialog.getByText(/Status starts fresh\. Versions, comments and history are not copied\./)).toBeInTheDocument()
    expect(dialog.queryByText(/Subtasks are not copied/)).not.toBeInTheDocument()
  })

  it("previews the source's values next to each option", async () => {
    // Was "Deadline · Oct 29" (the date read from the Vietnam wall time): now the deadline label in the viewer's zone.
    vi.stubEnv("TZ", "Europe/London")
    await openDialog()
    expect(optionRow("deadline")).toHaveTextContent("Deadline · Oct 29, 10:00")
    expect(optionRow("manager")).toHaveTextContent("Manager · Test User")
    expect(optionRow("assignee")).toHaveTextContent("Assignee · Dang")
    expect(optionRow("clientPrice")).toHaveTextContent("Client price · $54")
    expect(optionRow("payrollPeriod")).toHaveTextContent("Payroll period · October")
    expect(optionRow("links")).toHaveTextContent("Links & references · 1 link")
    expect(optionRow("files")).toHaveTextContent("Files · 1 file")
    expect(optionRow("tags")).toHaveTextContent("Tags · Promo")
  })

  it("shows an empty source field disabled, as Empty", async () => {
    const dialog = await openDialog({
      task: source({ deadline: null, managerId: null, clientPrice: null, payrollPeriodId: null, payrollPeriodName: null, notesEn: "<p></p>", notesVi: null, resourceItems: [], tags: [] }),
    })
    for (const [key, name] of [["deadline", "Deadline"], ["manager", "Manager"], ["clientPrice", "Client price"], ["payrollPeriod", "Payroll period"], ["notes", "Notes"], ["links", "Links & references"], ["files", "Files"], ["tags", "Tags"]]) {
      expect(box(dialog, name)).toHaveAttribute("aria-disabled", "true")
      expect(box(dialog, name)).toHaveAttribute("aria-checked", "false")
      expect(optionRow(key)).toHaveTextContent(`${name} · Empty`)
    }
    // Still filled: still offered.
    expect(box(dialog, "Type")).not.toHaveAttribute("aria-disabled", "true")
  })

  it("hides the Money options from someone without Money access, and never asks for them", async () => {
    vi.mocked(duplicateTask).mockResolvedValue({ data: { id: "copy-1", title: "Copy of Spring reel" } as TaskResponse } as never)
    const dialog = await openDialog({ canViewMoneyOf: () => false })
    expect(dialog.queryByRole("checkbox", { name: named("Client price") })).not.toBeInTheDocument()
    expect(dialog.queryByRole("checkbox", { name: named("Editor pay") })).not.toBeInTheDocument()
    expect(dialog.queryByText("Money")).not.toBeInTheDocument()
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(duplicateTask).toHaveBeenCalled())
    const body = vi.mocked(duplicateTask).mock.calls[0][2]
    expect(body.include?.clientPrice).toBe(false)
    expect(body.include?.editorPay).toBe(false)
  })

  it("sends the title, every include key explicitly and one key for this open", async () => {
    vi.mocked(duplicateTask).mockResolvedValue({ data: { id: "copy-1", title: "Reel B" } as TaskResponse } as never)
    const dialog = await openDialog()
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "  Reel B  " } })
    fireEvent.click(box(dialog, "Tags"))
    fireEvent.click(box(dialog, "Assignee"))
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(duplicateTask).toHaveBeenCalledTimes(1))
    const [workspaceId, taskId, body] = vi.mocked(duplicateTask).mock.calls[0]
    expect(workspaceId).toBe("ws-1")
    expect(taskId).toBe("src-1")
    expect(body).toEqual({
      title: "Reel B",
      include: {
        notes: true, links: true, files: true, tags: false, properties: true, type: true, deadline: true, manager: true,
        assignee: true, clientPrice: true, editorPay: true, payrollPeriod: true, document: false,
      },
      idempotencyKey: expect.any(String),
    })
    expect(Object.keys(body.include!).sort()).toEqual([...DUPLICATE_KEYS].sort())
    expect(body.idempotencyKey).not.toBe("")
  })

  it("closes, says so with an Open action and refreshes the list after a copy", async () => {
    vi.mocked(duplicateTask).mockResolvedValue({ data: { id: "copy-1", title: "Copy of Spring reel" } as TaskResponse } as never)
    const onDuplicated = vi.fn()
    const onOpenTask = vi.fn()
    const dialog = await openDialog({ onDuplicated, onOpenTask })
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(expect.objectContaining({ id: "copy-1" })))
    const shown = vi.mocked(toast.add).mock.calls[0][0]
    expect(shown).toMatchObject({ type: "success", title: "Task duplicated" })
    expect(shown.actionProps?.children).toBe("Open")
    ;(shown.actionProps?.onClick as () => void)()
    expect(onOpenTask).toHaveBeenCalledWith("copy-1")
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })

  it("keeps the dialog open with the error in English, and a new open gets a new key", async () => {
    vi.mocked(duplicateTask).mockRejectedValue(new ApiError(403, "Không có quyền", 1615))
    const onDuplicated = vi.fn()
    const dialog = await openDialog({ onDuplicated })
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    expect(await dialog.findByText("You need Money access to copy prices.")).toBeInTheDocument()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(onDuplicated).not.toHaveBeenCalled()
    expect(toast.add).not.toHaveBeenCalled()

    // The server refused (nothing was made): the next try is a new operation with its own key.
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(duplicateTask).toHaveBeenCalledTimes(2))
    const [first, second] = vi.mocked(duplicateTask).mock.calls.map((call) => call[2].idempotencyKey)
    expect(second).not.toBe(first)
  })

  it("resends the same key when the answer was lost, and a new open starts with a new one", async () => {
    vi.mocked(duplicateTask).mockRejectedValue(new TypeError("Failed to fetch"))
    const dialog = await openDialog()
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    expect(await dialog.findByText("Couldn't duplicate this task. Please try again.")).toBeInTheDocument()
    fireEvent.click(dialog.getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(duplicateTask).toHaveBeenCalledTimes(2))
    const [first, second] = vi.mocked(duplicateTask).mock.calls.map((call) => call[2].idempotencyKey)
    expect(second).toBe(first)
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    fireEvent.click(screen.getByText("Duplicate row"))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Duplicate" }))
    await waitFor(() => expect(duplicateTask).toHaveBeenCalledTimes(3))
    expect(vi.mocked(duplicateTask).mock.calls[2][2].idempotencyKey).not.toBe(first)
  })

  it("offers the Document for a document task and says a parent's subtasks stay behind", async () => {
    const doc = await openDialog({ task: source({ kind: "DOCUMENT" }) })
    expect(box(doc, "Document")).toHaveAttribute("aria-checked", "true")
    cleanup()
    const parent = await openDialog({ task: source({ kind: "PARENT" }) })
    expect(parent.getByText(/Subtasks are not copied\./)).toBeInTheDocument()
  })
})
