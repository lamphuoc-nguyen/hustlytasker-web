import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import WelcomeDialog from "./welcome-dialog"

describe("WelcomeDialog", () => {
  it("shows nothing when closed", () => {
    render(<WelcomeDialog open={false} onFinish={vi.fn()} />)

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("welcomes, then thanks, then finishes", () => {
    const onFinish = vi.fn()
    render(<WelcomeDialog open onFinish={onFinish} />)

    expect(screen.getByRole("dialog", { name: "Welcome to the new HustlyTasker" })).toBeTruthy()
    expect(screen.getByRole("img", { name: "Step 1 of 2" })).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Next" }))

    expect(screen.getByRole("dialog", { name: "Thank you." })).toBeTruthy()
    expect(screen.getByRole("img", { name: "Step 2 of 2" })).toBeTruthy()
    expect(screen.getByText(/from day one to today/)).toBeTruthy()
    expect(onFinish).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Let's go" }))

    expect(onFinish).toHaveBeenCalledOnce()
  })

  it("can only be left by going through it: no Skip, and Esc does nothing", () => {
    const onFinish = vi.fn()
    render(<WelcomeDialog open onFinish={onFinish} />)

    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" })

    expect(onFinish).not.toHaveBeenCalled()
    expect(screen.getByRole("dialog", { name: "Welcome to the new HustlyTasker" })).toBeTruthy()
  })

  it("stays on a dark surface in both themes, so the neon reads", () => {
    render(<WelcomeDialog open onFinish={vi.fn()} />)

    expect(screen.getByRole("dialog").classList.contains("dark")).toBe(true)
  })
})
