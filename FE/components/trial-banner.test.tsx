import { describe, expect, it } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import TrialBanner from "./trial-banner"

describe("TrialBanner — English UI", () => {
  it("warns in English, links the real site, and dismisses with an English label", () => {
    window.localStorage.clear()
    render(<TrialBanner />)

    expect(screen.getByRole("status")).toHaveTextContent(
      "Trial copy: changes here are wiped every Sunday at 02:00 (GMT+7). Do real work on hustlytasker.xyz."
    )
    expect(screen.getByRole("link", { name: "hustlytasker.xyz" })).toHaveAttribute("href", "https://hustlytasker.xyz")
    expect(screen.getByRole("status").textContent).not.toMatch(/[ạảãáàâấầẩẫậăắằẳẵặđ]/i)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss notice" }))
    expect(screen.queryByRole("status")).toBeNull()
  })
})
