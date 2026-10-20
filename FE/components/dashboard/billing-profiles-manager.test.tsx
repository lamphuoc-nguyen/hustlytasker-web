import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { BillingProfileResponse } from "@/lib/api"
import BillingProfilesManager from "./billing-profiles-manager"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the footer note about issued invoices sits behind the title's (?). */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    createBillingProfile: vi.fn(),
    deleteBillingProfile: vi.fn(),
    getBillingProfiles: vi.fn(),
    updateBillingProfile: vi.fn(),
  }
})

const PROFILE = {
  id: "bp-1",
  profileName: "Main USD account",
  beneficiaryName: "Acme Film Co",
  bankName: "VCB",
  accountNumber: "0123456789",
  swiftCode: null,
  address: null,
  currency: null,
  isDefault: true,
} as unknown as BillingProfileResponse

const NOTE = "Invoices already issued keep the bank details they were created with."

describe("BillingProfilesManager — help tip", () => {
  it("moves the note about issued invoices into the Bank details tip; the list stays as it was", () => {
    render(<BillingProfilesManager workspaceId="ws-1" profiles={[PROFILE]} onChange={vi.fn()} onDone={vi.fn()} />)
    expect(screen.getByRole("button", { name: "About Bank details" })).toHaveAccessibleDescription(NOTE)
    expect(screen.getByText(NOTE)).not.toBeVisible()
    expect(screen.getByText("Main USD account")).toBeVisible()
    expect(screen.getByText("Default")).toBeVisible()
  })
})
