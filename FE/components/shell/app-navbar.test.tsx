import { beforeEach, describe, expect, it } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { THEME_STORAGE_KEY } from "@/lib/theme"
import { ThemeToggleTabs } from "./app-navbar"

/**
 * WP3.F: the portal's and the guest review page's theme switch shows only icons, so each option carries its own name
 * (a nameless tab is announced as just "tab").
 */
describe("ThemeToggleTabs", () => {
  beforeEach(() => {
    try {
      localStorage.clear()
    } catch {
      // No storage: the switch still renders on "system".
    }
  })

  it("names the group and each icon-only option", () => {
    render(<ThemeToggleTabs />)
    expect(screen.getByRole("tablist", { name: "Theme" })).toBeInTheDocument()
    for (const name of ["Light", "Dark", "System"]) {
      const tab = screen.getByRole("tab", { name })
      expect(tab).toHaveAttribute("title", name)
      // The icon is decoration; the name comes from the label.
      expect(tab.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    }
  })

  it("marks the stored theme and switches on click", () => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, "dark")
    } catch {
      // Without storage the hook falls back to "system".
    }
    render(<ThemeToggleTabs />)
    expect(screen.getByRole("tab", { name: "Dark" })).toHaveAttribute("aria-selected", "true")
    fireEvent.click(screen.getByRole("tab", { name: "Light" }))
    expect(screen.getByRole("tab", { name: "Light" })).toHaveAttribute("aria-selected", "true")
  })
})
