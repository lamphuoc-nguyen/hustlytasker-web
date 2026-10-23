import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { reportsTabHref, reportsTabOf } from "./reports-tab"
import ReportsView from "./reports-view"

const replace = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaces: [{ id: "ws-1", name: "Velox Studio" }], workspaceId: "ws-1", workspaceRole: "OWNER",
    profile: { role: "OWNER" }, access: { role: "OWNER", permissions: {
      VIEW_ANALYTICS: { mode: "WORKSPACE", clientIds: [] }, VIEW_MONEY: { mode: "WORKSPACE", clientIds: [] },
    } }, accessLoading: false }),
}))

// The tabs' own content has its own tests; here only which one shows and how the switch moves.
vi.mock("@/components/dashboard/finance-report-view", () => ({
  default: ({ headerAction }: { headerAction?: React.ReactNode }) => (
    <div>
      <p>Finance content</p>
      {headerAction}
    </div>
  ),
}))
vi.mock("@/components/dashboard/reports/production-analytics-view", () => ({ default: () => <p>Production content</p> }))
vi.mock("@/components/dashboard/reports/monthly-rank-view", () => ({ default: () => <p>Monthly rank content</p> }))

beforeEach(() => replace.mockReset())

describe("reportsTabOf / reportsTabHref", () => {
  it("reads ?view= and writes it back", () => {
    expect(reportsTabOf("rank")).toBe("rank")
    expect(reportsTabOf("finance")).toBe("finance")
    expect(reportsTabOf(undefined)).toBe("production")
    expect(reportsTabOf("ranking")).toBe("production")
    expect(reportsTabOf(["rank"])).toBe("production")
    expect(reportsTabHref("rank")).toBe("/dashboard/reports?view=rank")
    expect(reportsTabHref("finance")).toBe("/dashboard/reports?view=finance")
    expect(reportsTabHref("production")).toBe("/dashboard/reports")
  })
})

describe("ReportsView", () => {
  it("?view=rank shows the Monthly rank tab", () => {
    render(<ReportsView tab="rank" />)
    expect(screen.getByRole("heading", { level: 1, name: "Monthly rank" })).toBeInTheDocument()
    expect(screen.getByText("Monthly rank content")).toBeInTheDocument()
    expect(screen.queryByText("Production content")).not.toBeInTheDocument()
    // The subtitle's explanation is the title's tip; the workspace name stays printed.
    expect(screen.getByRole("button", { name: "About Monthly rank" })).toHaveAccessibleDescription(
      "Editors ranked when a period's bonuses are calculated."
    )
    expect(screen.getByText("Editors ranked when a period's bonuses are calculated.")).not.toBeVisible()
    expect(screen.getByText("Velox Studio")).toBeVisible()
  })

  it("the switch moves between the three tabs through the URL", () => {
    const { unmount } = render(<ReportsView tab="production" />)
    expect(screen.getByText("Production content")).toBeInTheDocument()
    // The tab switch is the shared SegmentedToggle, a radio group (WP3.F, D12).
    fireEvent.click(screen.getByRole("radio", { name: "Monthly rank" }))
    expect(replace).toHaveBeenLastCalledWith("/dashboard/reports?view=rank")
    unmount()

    render(<ReportsView tab="rank" />)
    fireEvent.click(screen.getByRole("radio", { name: "Finance" }))
    expect(replace).toHaveBeenLastCalledWith("/dashboard/reports?view=finance")
    fireEvent.click(screen.getByRole("radio", { name: "Production" }))
    expect(replace).toHaveBeenLastCalledWith("/dashboard/reports")
  })

  it("Finance and Production still show their own content", () => {
    const { unmount } = render(<ReportsView tab="finance" />)
    expect(screen.getByText("Finance content")).toBeInTheDocument()
    unmount()
    render(<ReportsView tab="production" />)
    expect(screen.getByRole("heading", { level: 1, name: "Production analytics" })).toBeInTheDocument()
  })
})
