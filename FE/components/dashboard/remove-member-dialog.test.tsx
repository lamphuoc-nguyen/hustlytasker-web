import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError, getMemberUnpaidPay, removeMember } from "@/lib/api"
import type { MemberUnpaidPayResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import RemoveMemberDialog from "@/components/dashboard/remove-member-dialog"
import { checkMemberUnpaidPay, unpaidPaySentence } from "@/components/dashboard/payroll/unpaid-pay-warning"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getMemberUnpaidPay: vi.fn(), removeMember: vi.fn() }
})

const OWED: MemberUnpaidPayResponse = {
  userId: "u-mia",
  hasUnpaidPay: true,
  taskCount: 3,
  amountVnd: 1550000,
  periods: [
    { periodId: "pp-oct", periodName: "October 2026", status: "OPEN", taskCount: 1, amountVnd: 1000000 },
    { periodId: "pp-sep", periodName: "September 2026", status: "LOCKED", taskCount: 1, amountVnd: 500000 },
    { periodId: null, periodName: null, status: "NONE", taskCount: 1, amountVnd: 50000 },
  ],
}

const NOTHING_OWED: MemberUnpaidPayResponse = { userId: "u-mia", hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] }

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getMemberUnpaidPay).mockReset()
  vi.mocked(removeMember).mockReset()
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderDialog() {
  const onRemoved = vi.fn()
  const onOpenChange = vi.fn()
  render(
    <RemoveMemberDialog
      workspaceId="ws-1"
      workspaceName="Velox Production"
      member={{ userId: "u-mia", name: "Mia" }}
      onOpenChange={onOpenChange}
      onRemoved={onRemoved}
    />
  )
  return { onRemoved, onOpenChange }
}

describe("RemoveMemberDialog — unpaid-pay warning (round C, contract §4.6)", () => {
  it("checks first, then warns with the count, amount and periods — and still removes", async () => {
    vi.mocked(getMemberUnpaidPay).mockResolvedValue(okResponse(OWED))
    vi.mocked(removeMember).mockResolvedValue(okResponse({ userId: "u-mia", removed: true, unpaidPay: OWED }))
    const { onRemoved } = renderDialog()

    expect(screen.getByText("Checking unpaid pay...")).toBeInTheDocument()
    const dialog = await screen.findByRole("dialog")
    const warning = await within(dialog).findByText(/Mia has 3 completed tasks not paid yet/)
    expect(warning).toHaveTextContent("1.550.000 đ")
    expect(warning).toHaveTextContent("They will still be paid from the period — remove anyway?")
    expect(within(dialog).getByText("October 2026 · Open")).toBeInTheDocument()
    expect(within(dialog).getByText("September 2026 · Locked")).toBeInTheDocument()
    expect(within(dialog).getByText("Without a period")).toBeInTheDocument()
    expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-1", "u-mia")

    fireEvent.click(within(dialog).getByRole("button", { name: "Remove anyway" }))
    await waitFor(() => expect(removeMember).toHaveBeenCalledWith("ws-1", "u-mia"))
    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith("u-mia"))
    expect(toastAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Mia removed",
        description: "Their 3 unpaid completed tasks stay payable on the Salary page.",
      })
    )
  })

  it("asks plainly when nothing is owed", async () => {
    vi.mocked(getMemberUnpaidPay).mockResolvedValue(okResponse(NOTHING_OWED))
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Remove member" })).toBeEnabled())
    expect(within(dialog).queryByText(/not paid yet/)).not.toBeInTheDocument()
  })

  it("a failed check doesn't block the removal, and says what couldn't be checked", async () => {
    vi.mocked(getMemberUnpaidPay).mockRejectedValue(new ApiError(500, "QA-backend-text", 9999))
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    expect(
      await within(dialog).findByText(
        "Couldn't check unpaid pay in Velox Production. Check the Salary page there before removing."
      )
    ).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Remove member" })).toBeEnabled()
    expect(within(dialog).getByRole("button", { name: "Check again" })).toBeInTheDocument()
  })

  it("words a refused removal in English", async () => {
    vi.mocked(getMemberUnpaidPay).mockResolvedValue(okResponse(NOTHING_OWED))
    vi.mocked(removeMember).mockRejectedValue(new ApiError(400, "QA-backend-text", 1117))
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Remove member" })).toBeEnabled())
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove member" }))
    expect(await within(dialog).findByText("That person isn't a member of this workspace.")).toBeInTheDocument()
    expect(within(dialog).queryByText("QA-backend-text")).not.toBeInTheDocument()
  })
})

describe("checkMemberUnpaidPay / unpaidPaySentence", () => {
  it("skips workspaces the person isn't in (1117), lists the ones it couldn't read, and adds up the rest", async () => {
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId) => {
      if (workspaceId === "ws-a") return okResponse(OWED)
      if (workspaceId === "ws-b") throw new ApiError(400, "x", 1117)
      if (workspaceId === "ws-c") throw new ApiError(403, "x", 1103)
      return okResponse(NOTHING_OWED)
    })
    const check = await checkMemberUnpaidPay(
      [
        { id: "ws-a", name: "Production" },
        { id: "ws-b", name: "Archive" },
        { id: "ws-c", name: "Studio" },
        { id: "ws-d", name: "Sandbox" },
      ],
      "u-mia"
    )
    expect(check.owed.map((w) => w.workspaceName)).toEqual(["Production"])
    expect(check.unchecked).toEqual(["Studio"])
    expect(unpaidPaySentence("Mia", check, true)).toBe(
      "Mia has 3 completed tasks not paid yet (1.550.000 đ) in Production. They will still be paid from the period — remove anyway?"
    )
    expect(unpaidPaySentence("Mia", { owed: [], unchecked: [] })).toBeNull()
  })

  it("round D: shows the counts without any amount when the server sends none (a workspace admin who isn't a team admin)", async () => {
    const masked: MemberUnpaidPayResponse = {
      ...OWED,
      amountVnd: null,
      periods: OWED.periods.map((p) => ({ ...p, amountVnd: null })),
    }
    vi.mocked(getMemberUnpaidPay).mockResolvedValue(okResponse(masked))
    renderDialog()
    const dialog = await screen.findByRole("dialog")
    const warning = await within(dialog).findByText(/Mia has 3 completed tasks not paid yet/)
    expect(warning).toHaveTextContent(
      "Mia has 3 completed tasks not paid yet. They will still be paid from the period — remove anyway?"
    )
    expect(within(dialog).queryByText(/đ/)).not.toBeInTheDocument()
    expect(within(dialog).getByText("October 2026 · Open")).toBeInTheDocument()
  })
})
