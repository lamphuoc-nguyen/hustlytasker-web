import { useState } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ExchangeRates } from "@/lib/api"
import { PricingFields } from "@/components/dashboard/create-task/pricing-fields"
import { DEFAULT_PRICING, type PricingValue } from "@/components/dashboard/create-task/pricing-values"

const state = vi.hoisted(() => ({ rates: null as ExchangeRates | null }))

// The real vndPerUnit reads the table below, code by code (VND = 1), as the server's exchange-rates answer does.
vi.mock("@/lib/hooks/use-exchange-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-exchange-rates")>()
  return { ...actual, useExchangeRates: () => state.rates }
})

function ratesOf(vnd: Record<string, number>): ExchangeRates {
  return {
    rates: Object.entries(vnd).map(([code, value]) => ({ code, name: code, symbol: code, vnd: value })),
    asOf: "2026-10-26T00:00:00Z",
    live: true,
  }
}

const RATES = ratesOf({ VND: 1, USD: 26000, AUD: 17000, EUR: 28000 })

/** The block as a form holds it: its own state, and every value it reported. */
function Harness({ initial = DEFAULT_PRICING, seen }: { initial?: PricingValue; seen?: PricingValue[] }) {
  const [value, setValue] = useState(initial)
  return (
    <PricingFields
      value={value}
      onChange={(next) => {
        seen?.push(next)
        setValue(next)
      }}
    />
  )
}

const amount = (name: "Client price" | "Editor pay") => screen.getByRole("textbox", { name })
const picker = (name: "Client price currency" | "Editor pay currency") => screen.getByRole("combobox", { name })

/** Row text of the summary: "Exchange rate", "Revenue" or "Editor share". */
function summary(term: string) {
  return screen.getByText(term).closest("div")?.querySelector("dd")?.textContent
}

async function pickCurrency(name: "Client price currency" | "Editor pay currency", currencyName: RegExp) {
  fireEvent.click(picker(name))
  const list = await screen.findByRole("listbox")
  const option = within(list).getByRole("option", { name: currencyName })
  fireEvent.pointerDown(option)
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument())
}

beforeEach(() => {
  state.rates = RATES
})

describe("the create forms' Pricing block", () => {
  it("opens on dollars for the client and dong for the editor, labelled as the Pricing cell's fields", () => {
    render(<Harness />)
    expect(screen.getByText("Client price")).toBeInTheDocument()
    expect(screen.getByText("Editor pay")).toBeInTheDocument()
    expect(picker("Client price currency")).toHaveTextContent("$ USD")
    expect(picker("Editor pay currency")).toHaveTextContent("đ VND")
    expect(amount("Client price")).toHaveValue("")
    expect(amount("Editor pay")).toHaveValue("")
    // With the defaults the rate line reads as it always did.
    expect(summary("Exchange rate")).toBe("1 USD = 26.000 đ")
    expect(summary("Revenue")).toBe("0 đ")
    expect(screen.queryByText("Editor share")).not.toBeInTheDocument()
  })

  it("groups what is typed the way its currency is written", () => {
    render(<Harness />)
    fireEvent.change(amount("Client price"), { target: { value: "1250.5" } })
    fireEvent.change(amount("Editor pay"), { target: { value: "1500000" } })
    expect(amount("Client price")).toHaveValue("1,250.5")
    expect(amount("Editor pay")).toHaveValue("1.500.000")
  })

  it("keeps the number, unconverted, when a currency changes — as the Pricing cell does", async () => {
    const seen: PricingValue[] = []
    render(<Harness initial={{ ...DEFAULT_PRICING, clientPriceText: "1,250.5", editorPayText: "750.000" }} seen={seen} />)

    await pickCurrency("Client price currency", /Euro/)
    expect(picker("Client price currency")).toHaveTextContent("€ EUR")
    expect(amount("Client price")).toHaveValue("1,250.5")

    await pickCurrency("Editor pay currency", /US Dollar/)
    expect(amount("Editor pay")).toHaveValue("750,000")

    await pickCurrency("Client price currency", /Vietnamese Dong/)
    expect(amount("Client price")).toHaveValue("1.250,5")
    expect(seen.at(-1)).toEqual({ clientCurrency: "VND", clientPriceText: "1.250,5", editorCurrency: "USD", editorPayText: "750,000" })
  })

  it("lists today's rate of each chosen currency, and shows what each amount comes to in dong", () => {
    render(<Harness initial={{ clientCurrency: "EUR", clientPriceText: "100", editorCurrency: "AUD", editorPayText: "50" }} />)
    expect(summary("Exchange rate")).toBe("1 EUR = 28.000 đ · 1 AUD = 17.000 đ · 1 USD = 26.000 đ")
    // 100 EUR → 107,69 USD (through US cents, as the server stores it) × 26.000
    expect(summary("Revenue")).toBe("2.799.940 đ")
    expect(screen.getByText("≈ 2.799.940 đ")).toBeInTheDocument()
    // 50 AUD × 17.000
    expect(screen.getByText("≈ 850.000 đ")).toBeInTheDocument()
    expect(summary("Editor share")).toBe("30.4%")
    expect(screen.queryByText("The editor is paid more than the client pays for this task.")).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain("₫")
  })

  it("gives no ≈ hint under a dong amount or an empty one", () => {
    render(<Harness initial={{ clientCurrency: "VND", clientPriceText: "2.600.000", editorCurrency: "EUR", editorPayText: "" }} />)
    expect(summary("Revenue")).toBe("2.600.000 đ")
    expect(screen.queryByText(/^≈/)).not.toBeInTheDocument()
    expect(summary("Exchange rate")).toBe("1 EUR = 28.000 đ · 1 USD = 26.000 đ")
  })

  it("warns when the editor is paid more than the client pays, across currencies", () => {
    // 10 AUD → 6,54 USD → 170.040 đ; 10 USD → 260.000 đ
    render(<Harness initial={{ clientCurrency: "AUD", clientPriceText: "10", editorCurrency: "USD", editorPayText: "10" }} />)
    expect(summary("Revenue")).toBe("170.040 đ")
    expect(summary("Editor share")).toBe("152.9%")
    expect(screen.getByText("The editor is paid more than the client pays for this task.")).toBeInTheDocument()
  })

  it("says Loading… while the rates load, and — for an amount it can't read", () => {
    state.rates = null
    const { unmount } = render(<Harness initial={{ ...DEFAULT_PRICING, clientPriceText: "100", editorPayText: "500.000" }} />)
    expect(summary("Exchange rate")).toBe("Loading…")
    expect(summary("Revenue")).toBe("Loading…")
    expect(screen.queryByText("Editor share")).not.toBeInTheDocument()
    unmount()

    state.rates = RATES
    render(<Harness initial={{ ...DEFAULT_PRICING, clientPriceText: "12." }} />)
    expect(summary("Revenue")).toBe("—")
  })
})
