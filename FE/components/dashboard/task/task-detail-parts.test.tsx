import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { LinkRow, Row, formatDateTime } from "@/components/dashboard/task/task-detail-parts"

describe("Row", () => {
  it("renders its label and value", () => {
    render(<Row label="Deadline" value="Mar 3, 2026" />)
    expect(screen.getByText("Deadline")).toBeInTheDocument()
    expect(screen.getByText("Mar 3, 2026")).toBeInTheDocument()
  })

  it("renders nothing when there is no value, so a detail panel has no empty lines in it", () => {
    const { container } = render(<Row label="Deadline" value={null} />)
    expect(container).toBeEmptyDOMElement()

    const blank = render(<Row label="Deadline" value="" />)
    expect(blank.container).toBeEmptyDOMElement()
  })

  it("keeps a zero, which is a value someone entered", () => {
    render(<Row label="Price" value={0} />)
    expect(screen.getByText("0")).toBeInTheDocument()
  })
})

describe("LinkRow", () => {
  it("opens in a new tab without handing the opener over", () => {
    render(<LinkRow label="Delivery" href="https://example.com/cut.mp4" />)
    const link = screen.getByRole("link", { name: /example\.com/ })
    expect(link).toHaveAttribute("href", "https://example.com/cut.mp4")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
  })

  it("renders nothing without a link", () => {
    const { container } = render(<LinkRow label="Delivery" href={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("formatDateTime", () => {
  it("returns null for a missing date rather than the epoch", () => {
    expect(formatDateTime(null)).toBeNull()
  })

  it("formats an ISO instant", () => {
    // Asserted loosely: the exact string depends on the runner's timezone.
    expect(formatDateTime("2026-03-03T10:30:00Z")).toMatch(/Mar \d+, 2026/)
  })
})
