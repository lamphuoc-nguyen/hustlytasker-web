import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { ApiResponse, UserPreferencesResponse } from "@/lib/api"
import { getUserPreferences } from "@/lib/api"
import InterfacePreferencesCard from "./interface-preferences-card"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the card's scope and the field's explanation sit behind (?)s. */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getUserPreferences: vi.fn(), saveUserPreferences: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const SCOPE = "Yours only — it follows your account, not your browser."
const FIELD_HELP = "The view a project page opens in. Opening a sub project link still lands in Sub projects."

beforeEach(() => {
  vi.mocked(getUserPreferences).mockResolvedValue(ok<UserPreferencesResponse>({ defaultProjectView: "kanban" }))
})

describe("InterfacePreferencesCard — help tips", () => {
  it("shows the title, the field and its value; the explanations are in tips", async () => {
    render(<InterfacePreferencesCard />)
    const select = await screen.findByRole("combobox", { name: "Default project view" })

    expect(screen.getByRole("heading", { name: "Interface" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Interface" })).toHaveAccessibleDescription(SCOPE)
    expect(screen.getByText(SCOPE)).not.toBeVisible()

    expect(screen.getByText("Default project view", { selector: "span" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Default project view" })).toHaveAccessibleDescription(FIELD_HELP)
    // The select keeps the explanation as its own description.
    expect(select).toHaveAccessibleDescription(FIELD_HELP)
    expect(screen.getByText(FIELD_HELP)).not.toBeVisible()
    expect(select).toHaveTextContent("Board")
  })
})
