import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { TaskListItemResponse } from "@/lib/api"
import { useCancelTaskConfirm } from "./cancel-task-confirm"

const task = { id: "t1", title: "GPT-QA-Bulk-3" } as TaskListItemResponse

function Harness({ cancel }: { cancel: (task: TaskListItemResponse) => void }) {
  const confirm = useCancelTaskConfirm(cancel)
  return (
    <>
      <button onClick={() => confirm.ask(task)}>Cancel task row</button>
      {confirm.dialog}
    </>
  )
}

describe("useCancelTaskConfirm (BUG-S3-012)", () => {
  it("asks first and does nothing until the person confirms", async () => {
    const cancel = vi.fn()
    render(<Harness cancel={cancel} />)
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    fireEvent.click(screen.getByText("Cancel task row"))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Cancel this task?")).toBeInTheDocument()
    expect(within(dialog).getByText(/GPT-QA-Bulk-3/)).toBeInTheDocument()
    expect(cancel).not.toHaveBeenCalled()
  })

  it("Keep it closes the box and leaves the task alone", async () => {
    const cancel = vi.fn()
    render(<Harness cancel={cancel} />)
    fireEvent.click(screen.getByText("Cancel task row"))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Keep it" }))
    expect(cancel).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })

  it("Cancel task runs the cancel once, for the task that was asked about", async () => {
    const cancel = vi.fn()
    render(<Harness cancel={cancel} />)
    fireEvent.click(screen.getByText("Cancel task row"))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel task" }))
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith(task)
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  })
})
