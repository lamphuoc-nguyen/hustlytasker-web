import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"

import { StatusChip, statusChipStyle, statusChipText } from "./status-chip"
import { TASK_STATUSES } from "@/lib/api"
import { TASK_STATUS_LABELS } from "@/lib/constants/task"
import { COLUMN_ACCENTS, COLUMN_BADGE_STYLES } from "@/lib/task-status"

function chip(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>('[data-slot="status-chip"]')
  if (!el) throw new Error("no status chip rendered")
  return el
}

/** Every class that sets a font size on the chip or inside it. */
function sizeClasses(el: HTMLElement): string[] {
  return [el, ...el.querySelectorAll<HTMLElement>("*")]
    .flatMap((node) => (node.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => /^text-(\[|xs|sm|base|lg|\d)/.test(c))
}

describe("StatusChip", () => {
  it("shows the exact status and who acts next, on the stage's hue with its dot", () => {
    const { container } = render(<StatusChip status="Đã nhận feedback (khách)" turn="with you" />)
    const el = chip(container)
    expect(el).toHaveTextContent("Client requested changes · with you")
    expect(el).toHaveAttribute("data-stage", "revisions")
    for (const cls of COLUMN_BADGE_STYLES.revisions.split(" ")) expect(el).toHaveClass(cls)
    const dot = el.querySelector('[aria-hidden="true"]')
    expect(dot).toHaveClass(COLUMN_ACCENTS.revisions.dot)
    // The dot never carries meaning alone: the label is text.
    expect(dot?.textContent).toBe("")
  })

  it("shows the status alone while the turn is unknown", () => {
    const { container } = render(<StatusChip status="Đang sửa feedback (nội bộ)" turn={null} />)
    expect(chip(container)).toHaveTextContent(/^Fixing internal feedback$/)
  })

  it("names every known status with its TASK_STATUS_LABELS label", () => {
    for (const status of TASK_STATUSES) {
      expect(statusChipText(status)).toBe(TASK_STATUS_LABELS[status])
    }
  })

  it("keeps Overdue on its stage hue (In Progress, blue)", () => {
    const { container } = render(<StatusChip status="Quá hạn" turn="with a manager" />)
    const el = chip(container)
    expect(el).toHaveTextContent("Overdue · with a manager")
    expect(el).toHaveAttribute("data-stage", "inProgress")
  })

  it("reads the legacy spellings as Assigned and Cancelled", () => {
    expect(statusChipStyle("Đã nhận task")).toMatchObject({ label: "Assigned", column: "todo", known: true })
    expect(statusChipStyle("Đã hủy")).toMatchObject({ label: "Cancelled", column: null, cancelled: true })
  })

  it("strikes Cancelled through on the muted fill, without a stage dot", () => {
    const { container } = render(<StatusChip status="Đã huỷ" />)
    const el = chip(container)
    expect(el).toHaveAttribute("data-stage", "none")
    expect(el).toHaveClass("bg-muted", "text-muted-foreground")
    expect(el.querySelector(".line-through")).toHaveTextContent("Cancelled")
    expect(el.querySelector('[aria-hidden="true"]')).toBeNull()
  })

  it("shows an unknown status as its raw text on muted", () => {
    const { container } = render(<StatusChip status="Something new" />)
    const el = chip(container)
    expect(el).toHaveTextContent("Something new")
    expect(el).toHaveClass("bg-muted", "text-muted-foreground")
    expect(statusChipStyle("Something new").known).toBe(false)
  })

  it("stays at or above 12 px in both sizes", () => {
    const { container: sm } = render(<StatusChip status="Nhận task" turn="with Linh" />)
    const { container: md } = render(<StatusChip status="Nhận task" turn="with Linh" size="md" />)
    expect(sizeClasses(chip(sm))).toEqual(["text-xs"])
    expect(sizeClasses(chip(md))).toEqual(["text-sm"])
  })
})
