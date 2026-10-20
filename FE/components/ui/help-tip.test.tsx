import { describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"

import { HelpTip } from "./help-tip"
import { TooltipProvider } from "./tooltip"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog"

const TEXT = "Printed under Payment information on every invoice."

/** The open tooltip, if any — the description also lives in a hidden element for screen readers, so query the popup. */
function popup() {
  return document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
}

function renderTip(ui: React.ReactElement = <HelpTip topic="Payment terms" content={TEXT} />) {
  // As in the app: app/layout.tsx wraps everything in a TooltipProvider.
  return render(<TooltipProvider>{ui}</TooltipProvider>)
}

function trigger() {
  return screen.getByRole("button", { name: "About Payment terms" })
}

describe("HelpTip — accessibility", () => {
  it("is a plain button named after its topic, described by the text it holds", () => {
    renderTip()
    const button = trigger()
    expect(button).toHaveAttribute("type", "button")
    expect(button).toHaveAccessibleName("About Payment terms")
    expect(button).toHaveAccessibleDescription(TEXT)
    // Nothing is shown until someone asks.
    expect(popup()).toBeNull()
  })

  it("takes a full label instead of the topic, and falls back to a generic one", () => {
    renderTip(
      <>
        <HelpTip label="How invoice numbers work" topic="ignored" content="One sequence per workspace." />
        <HelpTip content="Something else." />
      </>
    )
    expect(screen.getByRole("button", { name: "How invoice numbers work" })).toHaveAccessibleDescription(
      "One sequence per workspace."
    )
    expect(screen.getByRole("button", { name: "More information" })).toHaveAccessibleDescription("Something else.")
  })

  it("lets a field reuse the description by id", () => {
    renderTip(
      <>
        <HelpTip topic="Footer" content="Printed at the bottom of every page." descriptionId="footer-help" />
        <input aria-label="Footer" aria-describedby="footer-help" />
      </>
    )
    expect(screen.getByRole("textbox", { name: "Footer" })).toHaveAccessibleDescription(
      "Printed at the bottom of every page."
    )
  })

  it("takes an inverse tone for a dark surface, without changing what it says", () => {
    renderTip(
      <>
        <HelpTip topic="Payment terms" content={TEXT} />
        <HelpTip topic="Version 2" content="You can leave this page." tone="inverse" />
      </>
    )
    expect(trigger()).toHaveAttribute("data-tone", "default")
    expect(trigger()).toHaveClass("text-muted-foreground")
    const inverse = screen.getByRole("button", { name: "About Version 2" })
    expect(inverse).toHaveAttribute("data-tone", "inverse")
    expect(inverse).toHaveClass("text-white/60")
    expect(inverse).not.toHaveClass("text-muted-foreground")
    expect(inverse).toHaveAccessibleDescription("You can leave this page.")
  })

  it("reads an array as paragraphs, spaced for the screen reader too", async () => {
    renderTip(<HelpTip topic="Download policy" content={["First paragraph.", "Second paragraph."]} />)
    const button = screen.getByRole("button", { name: "About Download policy" })
    expect(button).toHaveAccessibleDescription("First paragraph. Second paragraph.")
    fireEvent.pointerDown(button, { pointerType: "touch" })
    fireEvent.click(button)
    await waitFor(() => expect(popup()).not.toBeNull())
    const parts = [...popup()!.querySelectorAll(":scope > span")].map((el) => el.textContent)
    expect(parts).toEqual(["First paragraph.", "Second paragraph."])
  })
})

describe("HelpTip — opening", () => {
  it("opens on mouse hover and closes when the pointer leaves", async () => {
    renderTip()
    fireEvent.pointerEnter(trigger(), { pointerType: "mouse" })
    fireEvent.mouseEnter(trigger())
    fireEvent.mouseMove(trigger())
    await waitFor(() => expect(popup()).toHaveTextContent(TEXT))

    fireEvent.mouseLeave(trigger())
    await waitFor(() => expect(popup()).toBeNull())
  })

  it("opens when tabbed to, without moving focus, and Escape closes it", async () => {
    renderTip()
    fireEvent.keyDown(document.body, { key: "Tab" })
    act(() => trigger().focus())
    await waitFor(() => expect(popup()).toHaveTextContent(TEXT))
    expect(trigger()).toHaveFocus()

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })
    await waitFor(() => expect(popup()).toBeNull())
    expect(trigger()).toHaveFocus()
  })

  it("stays closed when focus is moved onto it by code rather than by Tab", async () => {
    renderTip()
    act(() => trigger().focus())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(popup()).toBeNull()
  })

  it("toggles on a touch tap — touch has no hover", async () => {
    renderTip()
    fireEvent.pointerDown(trigger(), { pointerType: "touch" })
    fireEvent.click(trigger())
    await waitFor(() => expect(popup()).toHaveTextContent(TEXT))

    fireEvent.pointerDown(trigger(), { pointerType: "touch" })
    fireEvent.click(trigger())
    await waitFor(() => expect(popup()).toBeNull())
  })

  it("a mouse click keeps it open rather than closing what hover just opened", async () => {
    renderTip()
    fireEvent.pointerEnter(trigger(), { pointerType: "mouse" })
    fireEvent.mouseEnter(trigger())
    await waitFor(() => expect(popup()).not.toBeNull())
    fireEvent.pointerDown(trigger(), { pointerType: "mouse" })
    fireEvent.click(trigger())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(popup()).toHaveTextContent(TEXT)
  })

  it("closes on a tap outside", async () => {
    renderTip(
      <>
        <HelpTip topic="Payment terms" content={TEXT} />
        <p>Elsewhere</p>
      </>
    )
    fireEvent.pointerDown(trigger(), { pointerType: "touch" })
    fireEvent.click(trigger())
    await waitFor(() => expect(popup()).not.toBeNull())

    const elsewhere = screen.getByText("Elsewhere")
    fireEvent.pointerDown(elsewhere, { pointerType: "touch" })
    fireEvent.mouseDown(elsewhere)
    fireEvent.pointerUp(elsewhere, { pointerType: "touch" })
    fireEvent.mouseUp(elsewhere)
    fireEvent.click(elsewhere)
    await waitFor(() => expect(popup()).toBeNull())
  })
})

describe("HelpTip — inside other things", () => {
  it("never submits the form it sits in", () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())
    renderTip(
      <form onSubmit={onSubmit}>
        <label htmlFor="terms">Terms</label>
        <HelpTip topic="Payment terms" content={TEXT} />
        <input id="terms" />
      </form>
    )
    fireEvent.click(trigger())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("doesn't trigger a clickable table row around it", async () => {
    const onRow = vi.fn()
    renderTip(
      <table>
        <tbody>
          <tr onClick={onRow}>
            <td>
              Invoice <HelpTip topic="Payment terms" content={TEXT} />
            </td>
          </tr>
        </tbody>
      </table>
    )
    fireEvent.pointerDown(trigger(), { pointerType: "touch" })
    fireEvent.click(trigger())
    expect(onRow).not.toHaveBeenCalled()
    await waitFor(() => expect(popup()).toHaveTextContent(TEXT))
  })

  it("opens inside a dialog without closing it", async () => {
    const onOpenChange = vi.fn()
    renderTip(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Invoice settings</DialogTitle>
            <HelpTip topic="Payment terms" content={TEXT} />
          </div>
          <DialogDescription className="sr-only">Settings for this invoice.</DialogDescription>
        </DialogContent>
      </Dialog>
    )
    const button = await screen.findByRole("button", { name: "About Payment terms" })
    // The dialog focuses its first button as it opens; that alone doesn't open the tip.
    await waitFor(() => expect(button).toHaveFocus())
    expect(popup()).toBeNull()
    fireEvent.pointerDown(button, { pointerType: "touch" })
    fireEvent.mouseDown(button)
    fireEvent.click(button)
    await waitFor(() => expect(popup()).toHaveTextContent(TEXT))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })
})
