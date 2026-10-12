import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import TaskOverdueBadge, { isReviewGroupStatus, overdueBadgeHint } from "@/components/dashboard/task-overdue-badge"

describe("TaskOverdueBadge", () => {
  it("follows the server's overdue flag only", () => {
    const { container, rerender } = render(<TaskOverdueBadge overdue={false} status="Đang thực hiện" />)
    expect(container).toBeEmptyDOMElement()
    rerender(<TaskOverdueBadge overdue={undefined} status="Đang thực hiện" />)
    expect(container).toBeEmptyDOMElement()
    rerender(<TaskOverdueBadge overdue status="Đã nộp video (nội bộ)" />)
    expect(screen.getByText("Overdue")).toBeInTheDocument()
  })

  it("explains a review-group flag: the status stays", () => {
    render(<TaskOverdueBadge overdue status="Đã gửi video (khách)" />)
    expect(screen.getByText(/the status is unchanged/)).toBeInTheDocument()
  })

  it("can be reached by keyboard where asked", () => {
    render(<TaskOverdueBadge overdue status="Quá hạn" focusable />)
    expect(screen.getByText("Overdue").closest("[data-slot=task-overdue-badge]")).toHaveAttribute("tabindex", "0")
  })
})

describe("overdue hints", () => {
  it("knows the review group", () => {
    expect(isReviewGroupStatus("Revision")).toBe(true)
    expect(isReviewGroupStatus("Đã sửa feedback (khách)")).toBe(true)
    expect(isReviewGroupStatus("Đang thực hiện")).toBe(false)
    expect(isReviewGroupStatus("Quá hạn")).toBe(false)
    expect(isReviewGroupStatus(null)).toBe(false)
  })

  it("words the tooltip per status", () => {
    expect(overdueBadgeHint("Đã nộp video (nội bộ)")).toBe("Past the deadline — the status is unchanged")
    expect(overdueBadgeHint("Quá hạn")).toMatch(/Not counted in pending pay/)
    expect(overdueBadgeHint("Đang thực hiện")).toBe("Past the deadline")
  })
})
