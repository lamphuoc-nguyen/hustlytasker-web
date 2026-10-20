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

  it("prints dong figures as \"1.500.000 đ\", like the invoice's PDF (owner decision 2026-10-20)", () => {
    givenInvoices([
      invoice({
        currency: "VND",
        subtotal: 1500000,
        totalDue: 1000000,
        items: [{ description: "Dựng phim", quantity: 1, unitPrice: 1500000, amount: 1500000 }],
      }),
    ])

    render(<PortalBillingView />)

    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    const rows = within(footer).getAllByRole("row").map((r) => r.textContent)
    expect(rows).toEqual(["Subtotal1.500.000 đ", "Less deposit-500.000 đ", "Total due1.000.000 đ"])
    expect(screen.getAllByText("1.500.000 đ").length).toBeGreaterThanOrEqual(2) // the line's rate and amount
  })

  it("prints a euro or Australian dollar invoice in its own currency (owner decision 2026-10-20)", () => {
    givenInvoices([
      invoice({
        currency: "€",
        subtotal: 1000,
        totalDue: 980,
        items: [{ description: "Edit A", quantity: 1, unitPrice: 1000, amount: 1000 }],
      }),
    ])

    const { unmount } = render(<PortalBillingView />)

    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    const rows = within(footer).getAllByRole("row").map((r) => r.textContent)
    expect(rows).toEqual(["Subtotal€1,000.00", "Less deposit-€20.00", "Total due€980.00"])
    unmount()

    givenInvoices([invoice({ currency: "AUD", subtotal: 1250, totalDue: 1250, items: [] })])
    render(<PortalBillingView />)
    expect(screen.getAllByText("A$1,250.00").length).toBeGreaterThanOrEqual(1)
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

describe("PortalBillingView — the invoice editor's sheet (V99)", () => {
  it("shows every field the agency set on the sheet, where the PDF prints it", () => {
    givenInvoices([
      invoice({
        title: "Tax invoice",
        dueDate: "2026-10-16T00:00:00",
        dueDateLabel: "PAY BY",
        poReference: "PO-77",
        issuer: { name: "Acme Studio", address: "12 Main St\nHanoi", email: "billing@acme.test" },
        billTo: { name: "Northwind Ltd", address: "1 Harbour Rd", email: "ap@northwind.test" },
        items: [
          { description: "Launch video", quantity: 2, unitPrice: 250, amount: 450, discountPercent: 10, groupLabel: "Brand North" },
          { description: "Teaser", quantity: 1, unitPrice: 150, amount: 150, discountPercent: null, groupLabel: "Brand North" },
          { description: "Rush fee", quantity: 1, unitPrice: 50, amount: 50, discountPercent: null, groupLabel: null },
        ],
        subtotal: 650,
        discountPercent: 10,
        discountAmount: 65,
        taxPercent: 8,
        taxAmount: 46.8,
        depositApplied: 100,
        totalDue: 531.8,
        notes: "Thanks for the work!",
        terms: "Net 15",
        paymentLink: "https://pay.example.com/inv",
        billing: { beneficiaryName: "Acme", bankName: "Test Bank", accountNumber: "000123", swiftCode: null, address: null, currency: "USD" },
      }),
    ])

    render(<PortalBillingView />)

    expect(screen.getByText("Tax invoice")).toBeInTheDocument()
    expect(screen.getByText(/Pay by .* · PO \/ Ref: PO-77/)).toBeInTheDocument()
    expect(screen.getByText("From").parentElement).toHaveTextContent("From · Acme Studio12 Main St Hanoibilling@acme.test")
    expect(screen.getByText("Bill to").parentElement).toHaveTextContent("Bill to · Northwind Ltd1 Harbour Rdap@northwind.test")
    // One group row before the run of "Brand North", a DISC. column for the line discount.
    expect(screen.getAllByText("Brand North")).toHaveLength(1)
    expect(screen.getByRole("columnheader", { name: "Disc." })).toBeInTheDocument()
    expect(screen.getByText("10%")).toBeInTheDocument()
    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    expect(within(footer).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "Subtotal$650.00",
      "Discount (10%)-$65.00",
      "Tax (8%)$46.80",
      "Less deposit-$100.00",
      "Total due$531.80",
    ])
    expect(screen.getByText("Thanks for the work!")).toBeInTheDocument()
    expect(screen.getByText("Net 15")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "https://pay.example.com/inv" })).toHaveAttribute("rel", "noopener noreferrer")
  })

  it("a voided invoice shows no payment link and no discount or tax rows, like its PDF", () => {
    givenInvoices([
      invoice({
        status: "VOID",
        subtotal: 200,
        discountAmount: 20,
        discountPercent: 10,
        taxAmount: 18,
        taxPercent: 10,
        totalDue: 198,
        paymentLink: "https://pay.example.com/void",
      }),
    ])

    render(<PortalBillingView />)

    expect(screen.queryByRole("link")).not.toBeInTheDocument()
    expect(screen.queryByText(/pay\.example\.com/)).not.toBeInTheDocument()
    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    expect(within(footer).queryByText(/^Discount/)).not.toBeInTheDocument()
    expect(within(footer).queryByText(/^Tax/)).not.toBeInTheDocument()
  })

  it("a voided invoice hides the bank details too, like its PDF (owner decision 2026-10-19)", () => {
    const billing = {
      beneficiaryName: "NGUYEN VAN A",
      bankName: "Vietcombank",
      accountNumber: "0011223344",
      swiftCode: "BFTVVNVX",
      address: "198 Tran Quang Khai",
      currency: "USD",
    }
    givenInvoices([
      invoice({ id: "void", invoiceNumber: "INV-2026-VOID", status: "VOID", billing, paymentLink: "https://pay.example.com/v" }),
      invoice({ id: "live", invoiceNumber: "INV-2026-LIVE", status: "SENT", billing }),
    ])

    render(<PortalBillingView />)

    const voidCard = screen.getByRole("heading", { name: "INV-2026-VOID" }).closest("article") as HTMLElement
    expect(within(voidCard).queryByText("Payment details")).not.toBeInTheDocument()
    expect(within(voidCard).queryByText("0011223344")).not.toBeInTheDocument()
    expect(within(voidCard).queryByText("Vietcombank")).not.toBeInTheDocument()
    expect(within(voidCard).queryByText("Pay online")).not.toBeInTheDocument()
    // The voided card still shows the invoice itself.
    expect(within(voidCard).getByText("Edit A")).toBeInTheDocument()
    // A live invoice of the same client keeps its payment details.
    const liveCard = screen.getByRole("heading", { name: "INV-2026-LIVE" }).closest("article") as HTMLElement
    expect(within(liveCard).getByText("Payment details")).toBeInTheDocument()
    expect(within(liveCard).getByText("0011223344")).toBeInTheDocument()
    expect(within(liveCard).getByText("Vietcombank")).toBeInTheDocument()
  })

  it("shows an edited due label on a due-on-receipt invoice, as the PDF prints it", () => {
    givenInvoices([invoice({ dueDate: null, dueDateLabel: "PAYABLE BY" })])

    render(<PortalBillingView />)

    expect(screen.getByText(/Payable by on receipt/)).toBeInTheDocument()
  })

  it("prints a link that isn't http(s) as plain text", () => {
    givenInvoices([invoice({ paymentLink: "javascript:alert(1)" })])

    render(<PortalBillingView />)

    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument()
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })

  it("renders an invoice issued before the editor exactly as before", () => {
    givenInvoices([invoice({ totalDue: 250 })])

    render(<PortalBillingView />)

    expect(screen.queryByText("From")).not.toBeInTheDocument()
    expect(screen.queryByText("Bill to")).not.toBeInTheDocument()
    expect(screen.queryByRole("columnheader", { name: "Disc." })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Notes$|^Terms$|Pay online/)).not.toBeInTheDocument()
    const footer = screen.getByText("Subtotal").closest("tfoot") as HTMLElement
    expect(within(footer).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "Subtotal$300.00",
      "Less deposit-$50.00",
      "Total due$250.00",
    ])
  })
})
