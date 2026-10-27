import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { ApiError } from "@/lib/api/client"
import { getBonusConfig, updateBonusConfig } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import BonusTiersCard, { parsePercent } from "./bonus-tiers-card"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getBonusConfig: vi.fn(), updateBonusConfig: vi.fn() }
})

let toastAdd: ReturnType<typeof vi.spyOn>

const CONFIG = {
  profileId: "p-1",
  maxTiers: 10,
  tiers: [
    { rank: 2, enabled: true, percent: 5 },
    { rank: 1, enabled: true, percent: 10 },
    { rank: 3, enabled: false, percent: 2.5 },
  ],
}

beforeEach(() => {
  vi.mocked(getBonusConfig).mockReset().mockResolvedValue(okResponse(CONFIG))
  vi.mocked(updateBonusConfig).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

describe("parsePercent", () => {
  it("takes 0..100 with up to two decimals", () => {
    expect(parsePercent("10")).toBe(10)
    expect(parsePercent("2.5")).toBe(2.5)
    expect(parsePercent("2,5")).toBe(2.5)
    expect(parsePercent("100")).toBe(100)
    expect(parsePercent("101")).toBeNull()
    expect(parsePercent("-1")).toBeNull()
    expect(parsePercent("")).toBeNull()
    expect(parsePercent("1.234")).toBeNull()
  })
})

describe("BonusTiersCard", () => {
  it("lists the tiers in rank order and saves the whole list", async () => {
    vi.mocked(updateBonusConfig).mockImplementation(async (_id, payload) => okResponse({ ...CONFIG, tiers: payload.tiers }))
    render(<BonusTiersCard profileId="p-1" canEdit />)

    const rank1 = await screen.findByLabelText("Rank 1")
    expect(rank1).toHaveValue("10")
    expect(screen.getByLabelText("Rank 3")).toBeDisabled()
    expect(screen.getByRole("switch", { name: "Rank 3 bonus on" })).not.toBeChecked()

    fireEvent.change(rank1, { target: { value: "12.5" } })
    fireEvent.click(screen.getByRole("button", { name: "Remove rank 3" }))
    fireEvent.click(screen.getByRole("button", { name: "Add tier" }))
    expect(screen.getByLabelText("Rank 3")).toHaveValue("0")
    fireEvent.change(screen.getByLabelText("Rank 3"), { target: { value: "1" } })
    // Outline, not lime (D12): the Salary page keeps its one lime fill for the period step.
    expect(screen.getByRole("button", { name: "Save tiers" }).className).not.toContain("bg-primary")
    fireEvent.click(screen.getByRole("button", { name: "Save tiers" }))

    await waitFor(() =>
      expect(updateBonusConfig).toHaveBeenCalledWith("p-1", {
        tiers: [
          { rank: 1, enabled: true, percent: 12.5 },
          { rank: 2, enabled: true, percent: 5 },
          { rank: 3, enabled: true, percent: 1 },
        ],
      })
    )
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Bonus tiers saved" }))
  })

  it("stops at ten tiers", async () => {
    vi.mocked(getBonusConfig).mockResolvedValue(
      okResponse({ ...CONFIG, tiers: Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, enabled: true, percent: 1 })) })
    )
    render(<BonusTiersCard profileId="p-1" canEdit />)
    await screen.findByLabelText("Rank 10")
    expect(screen.getByRole("button", { name: "Add tier" })).toBeDisabled()
    expect(screen.getByText("Up to 10 tiers.")).toBeInTheDocument()
  })

  it("refuses a percent outside 0-100 before calling the server, and words the server's 1596 in English", async () => {
    vi.mocked(updateBonusConfig).mockRejectedValue(new ApiError(400, "Bậc thưởng sai", 1596))
    render(<BonusTiersCard profileId="p-1" canEdit />)
    const rank1 = await screen.findByLabelText("Rank 1")
    fireEvent.change(rank1, { target: { value: "150" } })
    fireEvent.click(screen.getByRole("button", { name: "Save tiers" }))
    expect(await screen.findByText("Each percent must be a number from 0 to 100.")).toBeInTheDocument()
    expect(rank1).toHaveAttribute("aria-invalid", "true")
    expect(updateBonusConfig).not.toHaveBeenCalled()

    fireEvent.change(rank1, { target: { value: "15" } })
    fireEvent.click(screen.getByRole("button", { name: "Save tiers" }))
    expect(
      await screen.findByText("Bonus tiers aren't valid. Use ranks 1 to 10, each once, with a percent from 0 to 100.")
    ).toBeInTheDocument()
  })

  it("says when there is no tier, and is read-only for someone who isn't a team admin", async () => {
    vi.mocked(getBonusConfig).mockResolvedValue(okResponse({ ...CONFIG, tiers: [] }))
    render(<BonusTiersCard profileId="p-1" canEdit={false} />)
    expect(await screen.findByText("No bonus tiers: nobody gets a bonus.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Save tiers" })).not.toBeInTheDocument()
    expect(screen.getByText("Only the agency's Owner or Admins can change bonus tiers.")).toBeVisible()
  })

  it("explains how tiers work behind the title's (?), not under it", async () => {
    render(<BonusTiersCard profileId="p-1" canEdit />)
    const about =
      // QA S5 (BUG-S5-011): the bonus is a percent of the snapshotted TASK pay, not of the Base column (task pay plus
      // adjustments) that the period table shows beside it.
      "When bonuses are calculated, editors are ranked by their completed task pay in the period. Rank 1 gets its tier's percent of that task pay, rank 2 the next, and so on — adjustments are paid in full but are not part of it. Shared by every folder of the agency."
    expect(screen.getByRole("button", { name: "About Bonus tiers" })).toHaveAccessibleDescription(about)
    expect(screen.getByText(about)).not.toBeVisible()
    expect(screen.getByRole("heading", { name: "Bonus tiers" })).toBeInTheDocument()
  })

  it("shows a failed read with Retry", async () => {
    vi.mocked(getBonusConfig).mockReset()
      .mockRejectedValueOnce(new ApiError(403, "Không có quyền", 1102))
      .mockResolvedValueOnce(okResponse(CONFIG))
    render(<BonusTiersCard profileId="p-1" canEdit />)
    expect(await screen.findByText("Only the agency's Owner or Admins can do this.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(await screen.findByLabelText("Rank 1")).toBeInTheDocument()
  })
})
