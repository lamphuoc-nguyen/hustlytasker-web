import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { TaskResponse } from "@/lib/api"
import { submitTask } from "@/lib/api"
import TaskGuidedActions from "@/components/dashboard/task-view/task-guided-actions"
import { STATUS_IN_PROGRESS } from "@/components/dashboard/task-view/task-flow-rules"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  startTask: vi.fn(),
  submitTask: vi.fn(),
}))
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

const SUBMIT_HELP =
  "The task moves to Submitted for review and your managers are told. A video uploaded on this task needs no link; without one, add a delivery link."
const LINK_HELP = "Where your manager can watch the cut."

function task(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    id: "task-1",
    title: "Launch cut",
    version: 5,
    status: STATUS_IN_PROGRESS,
    assigneeId: "editor",
    kind: "MEDIA",
    clientReview: null,
    productLink: null,
    ...overrides,
  } as TaskResponse
}

async function openSubmit(current: TaskResponse, onChanged = vi.fn()) {
  render(<TaskGuidedActions task={current} viewer={{ userId: "editor", isAdmin: false }} onChanged={onChanged} />)
  fireEvent.click(screen.getByRole("button", { name: "Submit for review" }))
  return screen.findByRole("dialog", { name: "Submit for review" })
}

describe("TaskGuidedActions — Submit for review", () => {
  it("keeps what submitting does behind the title's (?), still describes the dialog, and opens on the link field", async () => {
    const dialog = await openSubmit(task())

    expect(within(dialog).getByRole("button", { name: "About submitting for review" })).toHaveAccessibleDescription(
      SUBMIT_HELP
    )
    expect(dialog).toHaveAccessibleDescription(SUBMIT_HELP)
    expect(document.querySelector('[data-slot="dialog-description"]')).toHaveClass("sr-only")
    const link = within(dialog).getByLabelText("Delivery link")
    await waitFor(() => expect(link).toHaveFocus())

    // What the field is for: in its (?) and still the field's description, not printed under it.
    expect(within(dialog).getByRole("button", { name: "About Delivery link" })).toHaveAccessibleDescription(LINK_HELP)
    expect(link).toHaveAccessibleDescription(LINK_HELP)
    expect(within(dialog).getByText(LINK_HELP)).not.toBeVisible()
  })

  it("prints what an empty field does to an existing link, and the invalid-link error", async () => {
    const dialog = await openSubmit(task({ productLink: "https://drive.example.test/cut" }))
    const link = within(dialog).getByLabelText("Delivery link")

    expect(within(dialog).getByText("Leave it empty to keep the current link.")).toBeVisible()
    expect(link).toHaveAccessibleDescription(`${LINK_HELP} Leave it empty to keep the current link.`)

    fireEvent.change(link, { target: { value: "not a link" } })
    expect(within(dialog).getByText("Enter a link that starts with http:// or https://.")).toBeVisible()
    expect(link).toHaveAccessibleDescription(`${LINK_HELP} Enter a link that starts with http:// or https://.`)
    expect(within(dialog).getByRole("button", { name: "Submit for review" })).toBeDisabled()
  })

  it("submits exactly as before — the (?) in the form never submits it", async () => {
    const onChanged = vi.fn()
    vi.mocked(submitTask).mockResolvedValue({ code: 200, message: "OK", data: task({ version: 6 }) })
    const dialog = await openSubmit(task(), onChanged)

    fireEvent.click(within(dialog).getByRole("button", { name: "About Delivery link" }))
    expect(submitTask).not.toHaveBeenCalled()

    fireEvent.change(within(dialog).getByLabelText("Delivery link"), {
      target: { value: "https://drive.example.test/v2" },
    })
    fireEvent.change(within(dialog).getByLabelText("Note for your manager (optional)"), { target: { value: "Ready" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit for review" }))

    await waitFor(() =>
      expect(submitTask).toHaveBeenCalledWith("task-1", { version: 5, productLink: "https://drive.example.test/v2", notes: "Ready" })
    )
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(task({ version: 6 })))
  })
})

describe("TaskGuidedActions — size, label and lime (WP1.C)", () => {
  const STATUS_ASSIGNED = "Nhận task"
  const STATUS_A4 = "Đã sửa feedback (nội bộ)"

  function show(current: TaskResponse, viewer = { userId: "editor", isAdmin: false }) {
    render(<TaskGuidedActions task={current} viewer={viewer} onChanged={vi.fn()} />)
  }

  it("Start is lime, at the default size, and its name stays visible on a phone (PLAN-REVIEW #28)", () => {
    show(task({ status: STATUS_ASSIGNED }))
    const start = screen.getByRole("button", { name: "Start" })
    expect(start).toHaveClass("bg-primary", "h-8")
    expect(start).not.toHaveClass("h-7")
    const label = within(start).getByText("Start")
    expect(label).toBeVisible()
    expect(label.className).not.toMatch(/sr-only/)
  })

  it("only the assignee gets Start", () => {
    show(task({ status: STATUS_ASSIGNED }), { userId: "someone-else", isAdmin: true })
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument()
  })

  it("Submit for review is lime on In progress, at the default size; below sm its icon carries it", () => {
    show(task())
    const submit = screen.getByRole("button", { name: "Submit for review" })
    expect(submit).toHaveClass("bg-primary", "h-8")
    // The bar's phone row keeps Start's word; Submit's word stays for screen readers only below sm.
    expect(within(submit).getByText("Submit for review")).toHaveClass("max-sm:sr-only")
  })

  it("Submit for review is outline at Internal feedback fixed, where Approve & send is the decision", () => {
    show(task({ status: STATUS_A4 }), { userId: "manager", isAdmin: true })
    const submit = screen.getByRole("button", { name: "Submit for review" })
    expect(submit).not.toHaveClass("bg-primary")
    expect(submit).toHaveClass("bg-background", "h-8")
  })

  it("never more than one lime button", () => {
    for (const status of [STATUS_ASSIGNED, STATUS_IN_PROGRESS, "Revision", STATUS_A4]) {
      const view = render(
        <TaskGuidedActions task={task({ status })} viewer={{ userId: "editor", isAdmin: true }} onChanged={vi.fn()} />
      )
      const lime = view.container.querySelectorAll("button.bg-primary")
      expect(lime.length, status).toBeLessThanOrEqual(1)
      view.unmount()
    }
  })
})
