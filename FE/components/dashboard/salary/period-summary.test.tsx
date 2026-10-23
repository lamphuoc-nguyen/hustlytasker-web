import { describe, expect, it } from "vitest"
import { render, screen } from "@testing-library/react"

import { testDetail, testEditor } from "@/lib/test-fixtures/payroll-salary"
import PeriodSummary, { BASE_SALARY_NOTE, PAYMENTS_NOTE, RECONSTRUCTED_NOTE } from "./period-summary"

describe("PeriodSummary — figures in view, explanations behind (?)", () => {
  it("gives Base salaries and Payments recorded their own tip, and keeps the figures and states on the cards", () => {
    render(<PeriodSummary detail={testDetail()} />)

    expect(screen.getByRole("button", { name: "About Base salaries" })).toHaveAccessibleDescription(BASE_SALARY_NOTE)
    expect(screen.getByRole("button", { name: "About Payments recorded" })).toHaveAccessibleDescription(PAYMENTS_NOTE)
    // The footnote is gone from the page: its sentences only live in the tips.
    expect(screen.getByText(BASE_SALARY_NOTE)).not.toBeVisible()
    expect(screen.getByText(PAYMENTS_NOTE)).not.toBeVisible()
    // A card without a description gets no (?); its state line stays.
    expect(screen.queryByRole("button", { name: "About Bonuses" })).not.toBeInTheDocument()
    expect(screen.getByText("Calculated when the period was locked")).toBeVisible()
    expect(screen.getByText("2 editors in this period")).toBeVisible()
    expect(screen.getByText("1 paid · 1 unpaid")).toBeVisible()
    // The period's state line stays as it was.
    expect(screen.getByRole("note")).toHaveTextContent(/^Locked since/)
  })

  it("keeps the rebuilt-snapshot warning in view and tips why", () => {
    render(<PeriodSummary detail={testDetail({ reconstructed: true })} />)

    expect(screen.getByText("Snapshot rebuilt — check the figures before paying.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About the rebuilt snapshot" })).toHaveAccessibleDescription(
      RECONSTRUCTED_NOTE
    )
    expect(screen.getByText(RECONSTRUCTED_NOTE)).not.toBeVisible()
  })

  it("says foreign-currency figures are estimates, with the rate rule in a tip", () => {
    render(<PeriodSummary detail={testDetail({ editors: [testEditor({ payoutCurrency: "USD" })] })} />)

    expect(screen.getByText("Foreign-currency figures are estimates at today's rate.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About the exchange rate" })).toHaveAccessibleDescription(
      "A payment converts at the rate of its own day."
    )
  })

  it("names the fallback rates as a state, without a tip", () => {
    render(
      <PeriodSummary detail={testDetail({ ratesLive: false, editors: [testEditor({ payoutCurrency: "USD" })] })} />
    )

    expect(screen.getByText("Foreign-currency figures are estimates at the fallback exchange rates.")).toBeVisible()
    expect(screen.queryByRole("button", { name: "About the exchange rate" })).not.toBeInTheDocument()
  })

  it("prints no rate line when everybody is paid in dong", () => {
    render(<PeriodSummary detail={testDetail()} />)
    expect(screen.queryByText(/Foreign-currency figures/)).not.toBeInTheDocument()
  })
})
