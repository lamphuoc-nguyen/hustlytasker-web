import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { RichTextView } from "./rich-text-view"

describe("RichTextView", () => {
  it("renders formatting, lists and links that open in a new tab", () => {
    render(
      <RichTextView
        html={
          '<h2>Brief</h2><div style="text-align: right; color: red">Right</div><div><b>Bold</b> <u>u</u> <s>s</s></div>' +
          '<ul><li>Bullet</li></ul><ol><li>First</li></ol><div><a href="https://ref.example/">Ref</a></div>'
        }
      />,
    )
    expect(screen.getByRole("heading", { level: 2, name: "Brief" })).toBeInTheDocument()
    expect(screen.getByText("Right")).toHaveAttribute("style", "text-align: right;")
    expect(screen.getByText("Bold").tagName).toBe("B")
    expect(screen.getByText("Bullet").closest("ul")).toBeInTheDocument()
    expect(screen.getByText("First").closest("ol")).toBeInTheDocument()
    const link = screen.getByRole("link", { name: "Ref" })
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer")
    // Styled by the shared rich-text rules (globals.css), checklists included.
    expect(link.closest("[data-slot=rich-text]")).toHaveClass("rich-text", "rich-checklist")
  })

  it("sanitizes what it renders", () => {
    const { container } = render(<RichTextView html={'<img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a><script>bad()</script>'} />)
    expect(container.querySelector("img, script")).toBeNull()
    expect(container.querySelector("a")).not.toHaveAttribute("href")
  })

  it("shows a document's checklist ticks", () => {
    const html = '<ul data-checklist="true"><li data-checked="true">Done</li><li>Todo</li></ul>'
    render(<RichTextView html={html} allow="document" />)
    expect(screen.getByText("Done")).toHaveAttribute("data-checked", "true")
    expect(screen.getByText("Todo")).not.toHaveAttribute("data-checked")
    expect(screen.getByText("Done").closest("ul")).toHaveAttribute("data-checklist", "true")
  })
})
