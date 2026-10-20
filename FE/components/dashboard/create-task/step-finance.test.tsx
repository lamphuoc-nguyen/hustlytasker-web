import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { emptyCreateTaskForm } from "@/components/dashboard/create-task/types"
import StepFinance from "./step-finance"
import StepPreview from "./step-preview"

vi.mock("@/lib/hooks/use-exchange-rates", () => ({
  useExchangeRates: () => ({ live: true, rates: [{ code: "USD", name: "US Dollar", symbol: "$", vnd: 25000 }] }),
  vndPerUnit: () => 25000,
}))

const form = { ...emptyCreateTaskForm, jobPriceUsd: "100", editorRewardVnd: "750000" }

describe("the create-task wizard writes the dong \"1.500.000 đ\" (owner decision 2026-10-20)", () => {
  it("Finance step: the field's sign, today's rate and the revenue", () => {
    const { container } = render(<StepFinance form={form} onChange={() => {}} />)
    expect(screen.getByText("Revenue (1 USD = 25.000 đ, today's rate)")).toBeInTheDocument()
    expect(screen.getByText("1.750.000 đ")).toBeInTheDocument()
    expect(screen.getByText("đ")).toBeInTheDocument()
    expect(container.textContent).not.toContain("₫")
  })

  it("Preview step: the editor reward and the revenue", () => {
    const { container } = render(<StepPreview form={form} members={[]} />)
    expect(screen.getByText("750.000 đ")).toBeInTheDocument()
    expect(screen.getByText("1.750.000 đ")).toBeInTheDocument()
    expect(container.textContent).not.toContain("₫")
  })
})
