import { describe, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"

import type { PortalInvoice } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import PortalBillingView from "./portal-billing-view"
import PortalGlancePanel from "./portal-glance-panel"

vi.mock("@/lib/hooks/use-portal", () => ({ usePortal: vi.fn() }))

function invoice(overrides: Partial<PortalInvoice>): PortalInvoice {
  return {
    id: "inv-1",
    invoiceNumber: "INV-2026-AB12",
    issueDate: "2026-10-01T00:00:00",
    dueDate: null,
    subtotal: 300,
    totalDue: 300,
    currency: "USD",
    status: "SENT",
    billing: null,
    items: [{ description: "Edit A", quantity: 1, unitPrice: 300, amount: 300 }],
    downloadable: false,
    workspaceId: "ws-1",
    clientId: 7,
    ...overrides,
  }
}

function givenInvoices(invoices: PortalInvoice[]) {
  vi.mocked(usePortal).mockReturnValue({ token: "t", tasks: [], invoices } as unknown as ReturnType<typeof usePortal>)
}

describe("PortalBillingView — deposit line and outstanding count (QA R1 review)", () => {
  it("explains a deposit between Subtotal and Total due", () => {
    givenInvoices([invoice({ totalDue: 250 })])

    render(<PortalBillingView />)

    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    const rows = within(footer).getAllByRole("row").map((r) => r.textContent)
    expect(rows).toEqual(["Subtotal$300.00", "Less deposit-$50.00", "Total due$250.00"])
  })

  it("shows no deposit line when the total equals the subtotal", () => {
    givenInvoices([invoice({ totalDue: 300 })])

    render(<PortalBillingView />)

    expect(screen.queryByText("Less deposit")).not.toBeInTheDocument()
  })

  it("does not count an invoice the deposit fully covered as outstanding", () => {
    givenInvoices([
      invoice({ id: "a", totalDue: 250 }),
      invoice({ id: "b", invoiceNumber: "INV-2026-ZERO", totalDue: 0 }),
      invoice({ id: "c", invoiceNumber: "INV-2026-PAID", status: "PAID" }),
    ])

    render(<PortalBillingView />)

    expect(screen.getByText("3 invoices, 1 outstanding.")).toBeInTheDocument()
  })
})

describe("PortalGlancePanel — outstanding total", () => {
  it("sums only invoices with something left to pay", () => {
    givenInvoices([
      invoice({ id: "a", totalDue: 250 }),
      invoice({ id: "b", totalDue: 0 }),
      invoice({ id: "c", status: "PAID", totalDue: 100 }),
    ])

    render(<PortalGlancePanel />)

    expect(screen.getByText("Outstanding").nextElementSibling?.textContent).toBe("$250.00")
    expect(screen.getByText("Paid").nextElementSibling?.textContent).toBe("$100.00")
  })
})

describe("PortalBillingView — payroll period (round C)", () => {
  it("names the period an invoice bills, and nothing for one without", () => {
    givenInvoices([
      invoice({ id: "a", payrollPeriodId: "pp-oct", payrollPeriodName: "October 2026" }),
      invoice({ id: "b", invoiceNumber: "INV-2026-NONE", issueDate: "2026-09-01T00:00:00" }),
    ])

    render(<PortalBillingView />)

    expect(screen.getByText(/Period: October 2026/)).toBeInTheDocument()
    expect(screen.getAllByText(/Period:/)).toHaveLength(1)
  })
})
