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
  "The task moves to Submitted for review and your managers are told. A video uploaded on this task needs no link."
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
    const link = within(dialog).getByLabelText("Delivery link (optional)")
    await waitFor(() => expect(link).toHaveFocus())

    // What the field is for: in its (?) and still the field's description, not printed under it.
    expect(within(dialog).getByRole("button", { name: "About Delivery link" })).toHaveAccessibleDescription(LINK_HELP)
    expect(link).toHaveAccessibleDescription(LINK_HELP)
    expect(within(dialog).getByText(LINK_HELP)).not.toBeVisible()
  })

  it("prints what an empty field does to an existing link, and the invalid-link error", async () => {
    const dialog = await openSubmit(task({ productLink: "https://drive.example.test/cut" }))
    const link = within(dialog).getByLabelText("Delivery link (optional)")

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

    fireEvent.change(within(dialog).getByLabelText("Delivery link (optional)"), {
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
