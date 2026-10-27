import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { emptyCreateTaskForm } from "@/components/dashboard/create-task/types"
import StepFinance from "./step-finance"
import StepPreview from "./step-preview"

// VND per unit of each currency (the dong is 1), as the server's exchange-rates answer reads code by code.
const RATES: Record<string, number> = { VND: 1, USD: 25000, EUR: 27000 }

vi.mock("@/lib/hooks/use-exchange-rates", () => ({
  useExchangeRates: () => ({ live: true, asOf: "2026-10-26T00:00:00Z", rates: [] }),
  vndPerUnit: (_rates: unknown, code: string) => RATES[code] ?? null,
}))

const form = { ...emptyCreateTaskForm, jobPriceUsd: "100", editorRewardVnd: "750000" }
const inEuros = { ...emptyCreateTaskForm, clientCurrency: "EUR", jobPriceUsd: "100", editorCurrency: "USD", editorRewardVnd: "40" }

/** Row text of the Finance step's summary: "Exchange rate", "Revenue" or "Editor share". */
function summary(term: string) {
  return screen.getByText(term).closest("div")?.querySelector("dd")?.textContent
}

/** A preview row's value pill. */
function previewValue(label: string) {
  return screen.getByText(label).parentElement?.lastElementChild?.textContent
}

describe("the create-task wizard's Finance step is the shared Pricing block", () => {
  it("each amount with its currency picker, today's rate and the revenue the client pays, in dong", () => {
    const { container } = render(<StepFinance form={form} onChange={() => {}} />)
    expect(screen.getByRole("combobox", { name: "Client price currency" })).toHaveTextContent("$ USD")
    expect(screen.getByRole("textbox", { name: "Client price" })).toHaveValue("100")
    expect(screen.getByRole("combobox", { name: "Editor pay currency" })).toHaveTextContent("đ VND")
    expect(screen.getByRole("textbox", { name: "Editor pay" })).toHaveValue("750000")
    expect(summary("Exchange rate")).toBe("1 USD = 25.000 đ")
    // Gross, what the client pays — the same "Revenue" as "Create several tasks".
    expect(summary("Revenue")).toBe("2.500.000 đ")
    expect(summary("Editor share")).toBe("30.0%")
    expect(container.textContent).not.toContain("₫")
  })

  it("other currencies: the rates in play and what each amount comes to", () => {
    render(<StepFinance form={inEuros} onChange={() => {}} />)
    expect(screen.getByRole("combobox", { name: "Client price currency" })).toHaveTextContent("€ EUR")
    expect(screen.getByRole("combobox", { name: "Editor pay currency" })).toHaveTextContent("$ USD")
    expect(summary("Exchange rate")).toBe("1 EUR = 27.000 đ · 1 USD = 25.000 đ")
    // 100 EUR → 108 USD → 2.700.000 đ; 40 USD → 1.000.000 đ
    expect(summary("Revenue")).toBe("2.700.000 đ")
    expect(screen.getByText("≈ 2.700.000 đ")).toBeInTheDocument()
    expect(screen.getByText("≈ 1.000.000 đ")).toBeInTheDocument()
  })

  it("Preview step: the client price and the editor pay in their currencies, and the revenue in dong", () => {
    const { container, unmount } = render(<StepPreview form={inEuros} members={[]} />)
    expect(previewValue("Client price")).toBe("€100")
    expect(previewValue("Editor pay")).toBe("$40")
    expect(previewValue("Revenue")).toBe("2.700.000 đ")
    expect(container.textContent).not.toContain("₫")
    unmount()

    render(<StepPreview form={form} members={[]} />)
    expect(previewValue("Client price")).toBe("$100")
    expect(previewValue("Editor pay")).toBe("750.000 đ")
    expect(previewValue("Revenue")).toBe("2.500.000 đ")
  })

  it("Preview step: — for an amount it can't read", () => {
    render(<StepPreview form={{ ...form, jobPriceUsd: "100." }} members={[]} />)
    expect(previewValue("Client price")).toBe("—")
    expect(previewValue("Revenue")).toBe("—")
  })
})
