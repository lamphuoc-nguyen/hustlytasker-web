import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { PortalTask } from "@/lib/api"
import DeliverableGrid from "./deliverable-grid"

const task = { id: "t-1", title: "Reel 7", status: "APPROVED", productLink: null, deliverable: null } as unknown as PortalTask

describe("DeliverableGrid (N111)", () => {
  it("disables a card with nothing to open instead of doing nothing on click", () => {
    const onOpen = vi.fn()
    render(<DeliverableGrid tasks={[task]} onOpen={onOpen} canOpen={() => false} emptyText="Empty" />)

    const card = screen.getByRole("button", { name: /Reel 7/ })
    expect(card).toBeDisabled()
    fireEvent.click(card)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it("opens every delivered card when canOpen is omitted, as the portal preview does", () => {
    const onOpen = vi.fn()
    render(<DeliverableGrid tasks={[task]} onOpen={onOpen} emptyText="Empty" />)

    fireEvent.click(screen.getByRole("button", { name: /Reel 7/ }))
    expect(onOpen).toHaveBeenCalledWith(task)
  })
})
