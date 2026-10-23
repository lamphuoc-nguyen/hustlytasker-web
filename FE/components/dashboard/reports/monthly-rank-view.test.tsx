import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { ApiError, getPayrollPeriodRanking, listPayrollPeriods } from "@/lib/api"
import type { PayrollPeriodRanking, PayrollRankingRow } from "@/lib/api"
import { formatMoney } from "@/lib/currency"
import { resetPayrollPeriodsCache } from "@/lib/hooks/use-payroll-periods"
import {
  AUG_2026,
  OCT_2026,
  SEP_2026,
  emptyPeriodList,
  okResponse,
  testPeriod,
  testPeriodList,
} from "@/lib/test-fixtures/payroll-periods"
import { testPeriodInfo } from "@/lib/test-fixtures/payroll-salary"
import MonthlyRankView, { hasBonusRankMismatch, rankDefaultPeriodId } from "./monthly-rank-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, listPayrollPeriods: vi.fn(), getPayrollPeriodRanking: vi.fn() }
})

const workspace = {
  profile: { id: "p-1", name: "Velox Studio", role: "OWNER" as string | null },
  workspaceRole: "OWNER" as string | null,
}

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: workspace.profile,
    workspaceId: "ws-1",
    workspaceRole: workspace.workspaceRole,
    workspaces: [],
  }),
}))

const SETTINGS_LINK = "Change in Folder settings"
const NOTE_LOCK = "Bonuses were given at lock by task pay only, so a position here can differ from the bonus rank."
const NOTE_OLD_APP =
  "Bonuses were given by the old app when it locked this period, so a position here can differ from the bonus rank."
/** The note that stays printed under the table when a position isn't its bonus tier; NOTE_LOCK / NOTE_OLD_APP is its tip. */
const MISMATCH_LINE = "A position here can differ from the bonus rank."
const ORDER_TIP = "About the ranking order"

function rankRow(overrides: Partial<PayrollRankingRow> = {}): PayrollRankingRow {
  const baseVnd = overrides.baseVnd ?? 1500000
  return {
    position: 1,
    userId: "u-anh",
    username: "anh",
    nickname: "Anh",
    displayName: "Anh",
    avatarUrl: null,
    totalTasks: 2,
    baseVnd,
    adjustmentsVnd: null,
    rankValueVnd: baseVnd + (overrides.adjustmentsVnd ?? 0),
    payoutCurrency: "VND",
    bonus: { rank: 1, percent: 10, amount: 150000 },
    bonusAmount: 150000,
    total: 1650000,
    ...overrides,
  }
}

const SEP_ROWS: PayrollRankingRow[] = [
  rankRow(),
  rankRow({
    position: 2,
    userId: "u-bao",
    username: "bao",
    nickname: null,
    displayName: "bao",
    totalTasks: 1,
    bonus: { rank: 2, percent: 5, amount: 75000 },
    bonusAmount: 75000,
    total: 1575000,
  }),
  rankRow({
    position: 3,
    userId: "u-chi",
    username: "chi",
    nickname: null,
    displayName: "chi",
    totalTasks: 1,
    baseVnd: 800000,
    bonus: null,
    bonusAmount: 0,
    total: 800000,
  }),
  rankRow({
    position: 4,
    userId: "u-dung",
    username: "dung",
    nickname: null,
    displayName: "dung",
    totalTasks: 1,
    baseVnd: 100000,
    bonus: null,
    bonusAmount: 0,
    total: 100000,
  }),
]

function ranking(overrides: Partial<PayrollPeriodRanking> = {}): PayrollPeriodRanking {
  return {
    period: testPeriodInfo(),
    rankingAvailable: true,
    fromOldApp: false,
    adjustmentsCounted: false,
    totals: { editorCount: 4, base: 3900000, adjustments: null, bonus: 225000, total: 4125000 },
    rows: SEP_ROWS,
    ...overrides,
  }
}

const OPEN_RANKING = ranking({
  period: testPeriodInfo({ id: "pp-oct", name: "October 2026", status: "OPEN", lockedAt: null }),
  rankingAvailable: false,
  totals: { editorCount: 0, base: 0, adjustments: null, bonus: 0, total: 0 },
  rows: [],
})

/**
 * Round E2 — the same period with "Count adjustments in the Monthly rank" on: Bao (1 200 000 + 500 000) overtakes Anh
 * (1 500 000 - 200 000) and keeps the tier 2 the Lock gave him; Dan has an adjustment only.
 */
const ON_ROWS: PayrollRankingRow[] = [
  rankRow({
    position: 1,
    userId: "u-bao",
    username: "bao",
    nickname: null,
    displayName: "bao",
    totalTasks: 1,
    baseVnd: 1200000,
    adjustmentsVnd: 500000,
    bonus: { rank: 2, percent: 5, amount: 60000 },
    bonusAmount: 60000,
    total: 1760000,
  }),
  rankRow({ position: 2, adjustmentsVnd: -200000, total: 1450000 }),
  rankRow({
    position: 3,
    userId: "u-chi",
    username: "chi",
    nickname: null,
    displayName: "chi",
    totalTasks: 1,
    baseVnd: 800000,
    adjustmentsVnd: 0,
    bonus: null,
    bonusAmount: 0,
    total: 800000,
  }),
  rankRow({
    position: 4,
    userId: "u-dan",
    username: "dan",
    nickname: null,
    displayName: "dan",
    totalTasks: 0,
    baseVnd: 0,
    adjustmentsVnd: 300000,
    bonus: null,
    bonusAmount: 0,
    total: 300000,
  }),
]

const ON_RANKING = ranking({
  adjustmentsCounted: true,
  totals: { editorCount: 4, base: 3500000, adjustments: 600000, bonus: 210000, total: 4310000 },
  rows: ON_ROWS,
})

beforeEach(() => {
  workspace.profile = { id: "p-1", name: "Velox Studio", role: "OWNER" }
  workspace.workspaceRole = "OWNER"
  resetPayrollPeriodsCache()
  vi.mocked(listPayrollPeriods).mockReset().mockResolvedValue(okResponse(testPeriodList()))
  vi.mocked(getPayrollPeriodRanking)
    .mockReset()
    .mockImplementation(async (_ws, periodId) =>
      okResponse(
        periodId === "pp-oct"
          ? OPEN_RANKING
          : periodId === "pp-aug"
            ? ranking({
                period: testPeriodInfo({ id: "pp-aug", name: "August 2026", status: "CLOSED" }),
                rows: [rankRow({ userId: "u-closed", displayName: "Closed Cut", nickname: "Closed Cut" })],
                totals: { editorCount: 1, base: 1500000, adjustments: null, bonus: 150000, total: 1650000 },
              })
            : ranking()
      )
    )
})

function bodyRows() {
  const table = screen.getByRole("table")
  return within(table).getAllByRole("row").slice(1)
}

async function pick(name: string | RegExp) {
  const trigger = screen.getByRole("combobox", { name: "Ranking period" })
  await waitFor(() => expect(trigger).toBeEnabled())
  fireEvent.click(trigger)
  const option = within(await screen.findByRole("listbox")).getByRole("option", { name })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe("hasBonusRankMismatch", () => {
  it("is true only when a row's bonus rank is not its position", () => {
    expect(hasBonusRankMismatch(SEP_ROWS)).toBe(false)
    expect(hasBonusRankMismatch(ON_ROWS)).toBe(true)
    expect(hasBonusRankMismatch([rankRow({ position: 2, bonus: { rank: 2, percent: 5, amount: 1 } })])).toBe(false)
    expect(hasBonusRankMismatch([rankRow({ position: 1, bonus: null }), rankRow({ position: 2, bonus: null })])).toBe(false)
    expect(hasBonusRankMismatch([])).toBe(false)
  })
})

describe("rankDefaultPeriodId", () => {
  it("is the newest locked or closed period, else the newest, else none", () => {
    expect(rankDefaultPeriodId([OCT_2026, SEP_2026, AUG_2026])).toBe("pp-sep")
    expect(rankDefaultPeriodId([OCT_2026, AUG_2026])).toBe("pp-aug")
    expect(rankDefaultPeriodId([OCT_2026, testPeriod("pp-nov", "OPEN", "November 2026")])).toBe("pp-oct")
    expect(rankDefaultPeriodId([])).toBeNull()
  })
})

describe("MonthlyRankView", () => {
  it("opens on the newest locked period and lists its editors in rank order, money like the Salary page", async () => {
    render(<MonthlyRankView />)

    expect(await screen.findByRole("table", { name: /Monthly rank of September 2026/ })).toBeInTheDocument()
    expect(vi.mocked(getPayrollPeriodRanking)).toHaveBeenCalledWith("ws-1", "pp-sep")
    expect(vi.mocked(getPayrollPeriodRanking)).not.toHaveBeenCalledWith("ws-1", "pp-oct")

    const headers = within(screen.getByRole("table")).getAllByRole("columnheader").map((h) => h.textContent)
    expect(headers).toEqual(["#", "Editor", "Tasks", "Base pay", "Bonus", "Total"])

    const rows = bodyRows()
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByRole("rowheader")).toHaveTextContent("Anh")
    expect(rows[0]).toHaveTextContent(formatMoney(1500000, "VND"))
    expect(rows[0]).toHaveTextContent(formatMoney(150000, "VND"))
    expect(rows[0]).toHaveTextContent("Rank 1 · 10%")
    expect(rows[0]).toHaveTextContent(formatMoney(1650000, "VND"))
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("bao")
    expect(rows[1]).toHaveTextContent("Rank 2 · 5%")
    expect(rows[2]).toHaveTextContent("No bonus")
    expect(rows[2]).toHaveTextContent(formatMoney(800000, "VND"))

    // The top three are marked; the fourth is not.
    expect(rows.slice(0, 3).every((row) => row.getAttribute("data-top") === "true")).toBe(true)
    expect(rows[3]).not.toHaveAttribute("data-top")
    expect(rows[0]).toHaveTextContent("top 3")
    expect(rows[3]).not.toHaveTextContent("top 3")
    expect(screen.getByText(/Ranked when bonuses were calculated on 1 Oct 2026/)).toBeInTheDocument()
    expect(screen.queryByText(/locked in the old app/i)).not.toBeInTheDocument()

    // Round E2, the default: adjustments not counted — said once, with the way to the setting; no Adjustments column.
    expect(screen.getByText(/Adjustments aren't counted in this ranking\./)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: SETTINGS_LINK })).toHaveAttribute(
      "href",
      "/dashboard/settings/workspace?tab=general"
    )
    // How the table is ordered waits behind the (?) after the period's name; it is no longer printed under the table.
    expect(screen.getByRole("button", { name: ORDER_TIP })).toHaveAccessibleDescription(
      "Ranked by base pay (the completed tasks the bonus calculation counted), then by number of tasks. The Salary page shows what each editor is paid, adjustments included."
    )
    expect(screen.getByText(/Ranked by base pay \(the completed tasks the bonus calculation counted\)/)).not.toBeVisible()
    expect(screen.queryByText(MISMATCH_LINE)).not.toBeInTheDocument()
    expect(screen.queryByText(NOTE_LOCK)).not.toBeInTheDocument()
    expect(screen.queryByText(NOTE_OLD_APP)).not.toBeInTheDocument()
  })

  it("with adjustments counted: an Adjustments column with signed amounts, the totals, and one note for the moved tiers", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(okResponse(ON_RANKING))
    render(<MonthlyRankView />)

    expect(await screen.findByRole("table", { name: /Monthly rank of September 2026/ })).toBeInTheDocument()
    expect(screen.getByText(/Adjustments are counted in this ranking\./)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: SETTINGS_LINK })).toBeInTheDocument()
    const headers = within(screen.getByRole("table")).getAllByRole("columnheader").map((h) => h.textContent)
    expect(headers).toEqual(["#", "Editor", "Tasks", "Base pay", "Adjustments", "Bonus", "Total"])

    const rows = bodyRows()
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByRole("rowheader")).toHaveTextContent("bao")
    expect(rows[0]).toHaveTextContent(`+${formatMoney(500000, "VND")}`)
    expect(rows[0]).toHaveTextContent("Rank 2 · 5%")
    expect(rows[0]).toHaveTextContent(formatMoney(1760000, "VND"))
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("Anh")
    expect(rows[1]).toHaveTextContent(formatMoney(-200000, "VND"))
    expect(rows[1]).toHaveTextContent("Rank 1 · 10%")
    // Chi has no adjustment: the server sends 0, shown as 0 đ (column order: #, Tasks, Base pay, Adjustments, …).
    expect(within(rows[2]).getAllByRole("cell")[3]).toHaveTextContent(formatMoney(0, "VND"))
    expect(rows[2]).not.toHaveTextContent("No adjustments")
    expect(within(rows[3]).getByRole("rowheader")).toHaveTextContent("dan")
    expect(rows[3]).toHaveTextContent(`+${formatMoney(300000, "VND")}`)
    expect(screen.getByText(new RegExp(`${formatMoney(4310000, "VND")} in all`))).toBeInTheDocument()

    expect(screen.getByRole("button", { name: ORDER_TIP })).toHaveAccessibleDescription(
      "Ranked by base pay plus adjustments, then by number of tasks."
    )
    // The moved tiers are seen in the table, so the note stays printed — once — and its reason waits in its tip.
    expect(screen.getAllByText(MISMATCH_LINE)).toHaveLength(1)
    expect(screen.getByText(MISMATCH_LINE)).toBeVisible()
    expect(screen.getByRole("button", { name: "About the bonus rank" })).toHaveAccessibleDescription(NOTE_LOCK)
    expect(screen.getByText(NOTE_LOCK)).not.toBeVisible()
    expect(screen.queryByText(NOTE_OLD_APP)).not.toBeInTheDocument()
  })

  it("with adjustments counted but nobody moved from their bonus tier, there is no note", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(
        ranking({
          adjustmentsCounted: true,
          totals: { editorCount: 4, base: 3900000, adjustments: 0, bonus: 225000, total: 4125000 },
          rows: SEP_ROWS.map((row) => ({ ...row, adjustmentsVnd: 0 })),
        })
      )
    )
    render(<MonthlyRankView />)

    expect(await screen.findByRole("columnheader", { name: "Adjustments" })).toBeInTheDocument()
    expect(screen.queryByText(MISMATCH_LINE)).not.toBeInTheDocument()
    expect(screen.queryByText(NOTE_LOCK)).not.toBeInTheDocument()
  })

  it("a profile admin who can't change workspace settings sees the mode without the link", async () => {
    workspace.workspaceRole = "MEMBER"
    render(<MonthlyRankView />)

    expect(await screen.findByText(/Adjustments aren't counted in this ranking\./)).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: SETTINGS_LINK })).not.toBeInTheDocument()
  })

  it("a period locked in the old app says so, without a Calculate bonuses date", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(ranking({ fromOldApp: true, period: testPeriodInfo({ legacyMonth: 9, legacyYear: 2026 }) }))
    )
    render(<MonthlyRankView />)

    expect(await screen.findByRole("table", { name: /Monthly rank of September 2026/ })).toBeInTheDocument()
    expect(screen.getByText("Locked in the old app")).toBeVisible()
    expect(screen.getByRole("button", { name: ORDER_TIP })).toHaveAccessibleDescription(
      "This period was locked in the old app: its figures and bonuses come from the old app's data. Ranked by base pay, then by number of tasks. The Salary page shows what each editor is paid, adjustments included."
    )
    expect(screen.queryByText(/Ranked when bonuses were calculated on/)).not.toBeInTheDocument()
    expect(screen.queryByText(/listed first/)).not.toBeInTheDocument()
    // Every position here is its bonus tier: no note.
    expect(screen.queryByText(NOTE_OLD_APP)).not.toBeInTheDocument()
  })

  it("an old-app period ordered by money keeps each stored bonus on its row, and the note names the old app", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(
        ranking({
          fromOldApp: true,
          period: testPeriodInfo({ legacyMonth: 4, legacyYear: 2026 }),
          totals: { editorCount: 2, base: 3000000, adjustments: null, bonus: 200000, total: 3200000 },
          rows: [
            rankRow({
              position: 1,
              userId: "u-bao",
              displayName: "bao",
              nickname: null,
              baseVnd: 2000000,
              bonus: { rank: 2, percent: 5, amount: 100000 },
              bonusAmount: 100000,
              total: 2100000,
            }),
            rankRow({ position: 2, baseVnd: 1000000, bonus: { rank: 1, percent: 10, amount: 100000 }, total: 1100000 }),
          ],
        })
      )
    )
    render(<MonthlyRankView />)

    expect(await screen.findByRole("table", { name: /Monthly rank of September 2026/ })).toBeInTheDocument()
    const rows = bodyRows()
    expect(rows[0]).toHaveTextContent("Rank 2 · 5%")
    expect(rows[1]).toHaveTextContent("Rank 1 · 10%")
    expect(screen.getByText(MISMATCH_LINE)).toBeVisible()
    expect(screen.getByRole("button", { name: "About the bonus rank" })).toHaveAccessibleDescription(NOTE_OLD_APP)
    expect(screen.getAllByText(NOTE_OLD_APP)).toHaveLength(1)
    expect(screen.queryByText(NOTE_LOCK)).not.toBeInTheDocument()
    expect(screen.queryByRole("columnheader", { name: "Adjustments" })).not.toBeInTheDocument()
  })

  it("a legacy period locked in this app is not called an old-app one", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(ranking({ fromOldApp: false, period: testPeriodInfo({ legacyMonth: 9, legacyYear: 2026 }) }))
    )
    render(<MonthlyRankView />)

    expect(await screen.findByText(/Ranked when bonuses were calculated on 1 Oct 2026/)).toBeInTheDocument()
    expect(screen.queryByText(/locked in the old app/i)).not.toBeInTheDocument()
  })

  it("an open period says the ranking comes with Calculate bonuses", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(
      okResponse(testPeriodList({ periods: [OCT_2026], defaultPeriodId: OCT_2026.id }))
    )
    render(<MonthlyRankView />)

    expect(
      await screen.findByText("The ranking appears once this period is locked (Calculate bonuses).")
    ).toBeInTheDocument()
    expect(vi.mocked(getPayrollPeriodRanking)).toHaveBeenCalledWith("ws-1", "pp-oct")
    expect(screen.queryByRole("table")).not.toBeInTheDocument()
    expect(screen.getByText(/Adjustments aren't counted in this ranking\./)).toBeInTheDocument()
  })

  it("a picked period is read by its id", async () => {
    render(<MonthlyRankView />)
    await screen.findByRole("table", { name: /September 2026/ })

    await pick(/August 2026/)
    expect(await screen.findByRole("table", { name: /August 2026/ })).toBeInTheDocument()
    expect(vi.mocked(getPayrollPeriodRanking).mock.lastCall).toEqual(["ws-1", "pp-aug"])
    expect(screen.getByText("Closed Cut")).toBeInTheDocument()

    await pick(/October 2026/)
    expect(
      await screen.findByText("The ranking appears once this period is locked (Calculate bonuses).")
    ).toBeInTheDocument()
  })

  it("a workspace without a period says so and asks for no ranking", async () => {
    vi.mocked(listPayrollPeriods).mockResolvedValue(okResponse(emptyPeriodList()))
    render(<MonthlyRankView />)

    expect(await screen.findByText("No payroll periods yet.")).toBeInTheDocument()
    // Where periods come from stays; how they are ranked is the title's tip.
    expect(screen.getByText("Periods are created on the Salary page.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About payroll periods" })).toHaveAccessibleDescription(
      "Each one is ranked when its bonuses are calculated."
    )
    expect(vi.mocked(getPayrollPeriodRanking)).not.toHaveBeenCalled()
  })

  it("no payroll access (403 / 1103) shows a notice, not an error", async () => {
    vi.mocked(getPayrollPeriodRanking).mockRejectedValue(new ApiError(403, "QA-backend-text", 1103))
    render(<MonthlyRankView />)

    expect(await screen.findByText("Monthly rank is for the agency's Owners and Admins")).toBeInTheDocument()
    // What to do stays printed; why it has the Salary page's access is the title's tip.
    expect(screen.getByText("Ask the agency Owner to make you an agency Admin if you need to see it.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Monthly rank access" })).toHaveAccessibleDescription(
      "The ranking shows pay, so it has the Salary page's access."
    )
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("a locked plan (403 / 1271) shows the plan message, not the access notice", async () => {
    vi.mocked(getPayrollPeriodRanking).mockRejectedValue(new ApiError(403, "QA-backend-text", 1271))
    render(<MonthlyRankView />)

    expect(await screen.findByText("Your agency's plan is locked. Renew it to use this again.")).toBeInTheDocument()
    expect(screen.queryByText("Monthly rank is for the agency's Owners and Admins")).not.toBeInTheDocument()
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()
  })

  it("a 403 without a code still counts as no payroll access", async () => {
    vi.mocked(getPayrollPeriodRanking).mockRejectedValue(new ApiError(403, "Forbidden"))
    render(<MonthlyRankView />)

    expect(await screen.findByText("Monthly rank is for the agency's Owners and Admins")).toBeInTheDocument()
  })

  it("a known non-admin of the team gets the notice without any call", async () => {
    workspace.profile = { id: "p-1", name: "Velox Studio", role: "MEMBER" }
    render(<MonthlyRankView />)

    expect(screen.getByText("Monthly rank is for the agency's Owners and Admins")).toBeInTheDocument()
    expect(vi.mocked(listPayrollPeriods)).not.toHaveBeenCalled()
    expect(vi.mocked(getPayrollPeriodRanking)).not.toHaveBeenCalled()
  })

  it("words another failure in English and can try again", async () => {
    vi.mocked(getPayrollPeriodRanking).mockRejectedValueOnce(new ApiError(404, "QA-backend-text", 1603))
    render(<MonthlyRankView />)

    expect(
      await screen.findByText("This payroll period wasn't found in this folder. Reload and pick another one.")
    ).toBeInTheDocument()
    expect(screen.queryByText("QA-backend-text")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByRole("table", { name: /September 2026/ })).toBeInTheDocument()
  })

  it("a period locked with adjustments only has nobody to rank while adjustments aren't counted", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(ranking({ rows: [], totals: { editorCount: 0, base: 0, adjustments: null, bonus: 0, total: 0 } }))
    )
    render(<MonthlyRankView />)

    expect(await screen.findByText("Nobody is ranked in this period.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About this ranking" })).toHaveAccessibleDescription(
      "Its snapshot holds no completed task with an editor, so there is nothing to rank. The Salary page shows any adjustments."
    )
    expect(screen.getByText(/Its snapshot holds no completed task with an editor/)).not.toBeVisible()
  })

  it("an editor listed only for adjustments that net to 0 shows 0 đ in Adjustments, never 'No adjustments'", async () => {
    // ke2-final review finding: +200 000 and -200 000 for Dan, no task — the server lists him (adjustments counted) with
    // adjustmentsVnd 0, the same value it sends for an editor without any adjustment.
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(
        ranking({
          adjustmentsCounted: true,
          totals: { editorCount: 2, base: 1500000, adjustments: 0, bonus: 150000, total: 1650000 },
          rows: [
            rankRow({ position: 1, adjustmentsVnd: 0 }),
            rankRow({
              position: 2,
              userId: "u-dan",
              username: "dan",
              nickname: null,
              displayName: "dan",
              totalTasks: 0,
              baseVnd: 0,
              adjustmentsVnd: 0,
              bonus: null,
              bonusAmount: 0,
              total: 0,
            }),
          ],
        })
      )
    )
    render(<MonthlyRankView />)

    expect(await screen.findByRole("columnheader", { name: "Adjustments" })).toBeInTheDocument()
    const rows = bodyRows()
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("dan")
    const adjustmentsCell = within(rows[1]).getAllByRole("cell")[3]
    expect(adjustmentsCell).toHaveTextContent(formatMoney(0, "VND"))
    expect(adjustmentsCell).not.toHaveTextContent("+")
    expect(screen.queryByText("No adjustments")).not.toBeInTheDocument()
  })

  it("with adjustments counted, an empty ranking means no task and no adjustment", async () => {
    vi.mocked(getPayrollPeriodRanking).mockResolvedValue(
      okResponse(
        ranking({
          adjustmentsCounted: true,
          rows: [],
          totals: { editorCount: 0, base: 0, adjustments: 0, bonus: 0, total: 0 },
        })
      )
    )
    render(<MonthlyRankView />)

    expect(await screen.findByRole("button", { name: "About this ranking" })).toHaveAccessibleDescription(
      "Its snapshot holds no completed task with an editor and the period has no adjustment, so there is nothing to rank."
    )
    expect(screen.getByText(/Adjustments are counted in this ranking\./)).toBeInTheDocument()
  })
})
