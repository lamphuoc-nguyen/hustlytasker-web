import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { MessageSquare } from "lucide-react"

import { NextStepStrip, type NextStepAction } from "./next-step-strip"
import { TooltipProvider } from "@/components/ui/tooltip"

function renderStrip(ui: React.ReactElement) {
  // As in the app: app/layout.tsx wraps everything in a TooltipProvider (HelpTip needs it).
  return render(<TooltipProvider>{ui}</TooltipProvider>)
}

function strip(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>('[data-slot="next-step-strip"]')
  if (!el) throw new Error("no strip rendered")
  return el
}

/** A lime fill: `bg-primary` itself (not a `bg-primary/…` tint). */
function limeFilled(root: HTMLElement): HTMLElement[] {
  return [root, ...root.querySelectorAll<HTMLElement>("*")].filter((node) =>
    (node.getAttribute("class") ?? "").split(/\s+/).includes("bg-primary")
  )
}

const LINE = "Your turn: upload a new version, then press Confirm fix done."

describe("NextStepStrip", () => {
  it("shows the label and the line, with role=status on the line only", () => {
    const { container } = renderStrip(<NextStepStrip line={LINE} />)
    const status = screen.getByRole("status")
    expect(status).toHaveTextContent(LINE)
    expect(status.tagName).toBe("P")
    expect(screen.getAllByRole("status")).toHaveLength(1)
    const el = strip(container)
    expect(el).not.toHaveAttribute("role")
    expect(el).toHaveTextContent(`Next step${LINE}`)
    // The label is not part of the announced region.
    expect(status).not.toHaveTextContent("Next step")
  })

  it("takes another label", () => {
    renderStrip(<NextStepStrip label="Waiting" line="With Minh for review." />)
    expect(screen.getByText("Waiting")).toHaveClass("text-primary-ink", "text-xs")
  })

  it("puts the explanation behind one (?) outside the status line", () => {
    renderStrip(
      <NextStepStrip
        line="Your turn: upload a new version with the fixes."
        help="When it's ready, the open notes are marked resolved and the task moves on by itself."
      />
    )
    const tip = screen.getByRole("button", { name: "About next step" })
    expect(tip).toHaveAccessibleDescription(
      "When it's ready, the open notes are marked resolved and the task moves on by itself."
    )
    expect(screen.getByRole("status").contains(tip)).toBe(false)
    expect(screen.getByRole("status")).toHaveTextContent(/^Your turn: upload a new version with the fixes\.$/)
  })

  it.each<NextStepAction["variant"]>([undefined, "outline", "link"])(
    "renders the action as an outline or link button, never lime (variant %s)",
    (variant) => {
      const onClick = vi.fn()
      const { container } = renderStrip(
        <NextStepStrip
          line="Client messages are in Chat."
          action={{ label: "Open chat", onClick, variant, icon: <MessageSquare /> }}
        />
      )
      const button = screen.getByRole("button", { name: "Open chat" })
      expect(button).toHaveAttribute("type", "button")
      expect(limeFilled(strip(container))).toHaveLength(0)
      expect(button).toHaveClass(variant === "link" ? "text-primary-ink" : "border-border")
      fireEvent.click(button)
      expect(onClick).toHaveBeenCalledTimes(1)
      expect(screen.getByRole("status").contains(button)).toBe(false)
    }
  )

  it("renders no button without an action, and no lime anywhere", () => {
    const { container } = renderStrip(<NextStepStrip line={LINE} help="More." />)
    expect(screen.getAllByRole("button")).toHaveLength(1) // only the (?)
    expect(limeFilled(strip(container))).toHaveLength(0)
  })

  it("keeps its text at 12 px or more", () => {
    const { container } = renderStrip(<NextStepStrip line={LINE} />)
    const sizes = [...strip(container).querySelectorAll<HTMLElement>("*")]
      .flatMap((node) => (node.getAttribute("class") ?? "").split(/\s+/))
      .filter((c) => /^text-(\[|xs|sm|base|lg|\d)/.test(c))
    expect(sizes.sort()).toEqual(["text-sm", "text-xs"])
  })
})
