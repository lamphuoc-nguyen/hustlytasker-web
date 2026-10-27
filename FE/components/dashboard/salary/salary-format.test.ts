import { describe, expect, it } from "vitest"

import { testEditor, testPayment } from "@/lib/test-fixtures/payroll-salary"
import {
  breakdownPath,
  discrepancyKindLabels,
  editorName,
  paidOutText,
  payoutEstimateText,
  payrollCsv,
  payrollCsvFileName,
  rateText,
  unpaidReasonLabels,
} from "./salary-format"

describe("salary-format", () => {
  it("names an editor by nickname, then username", () => {
    expect(editorName({ nickname: "An", username: "an" })).toBe("An")
    expect(editorName({ nickname: null, username: "an" })).toBe("an")
    expect(editorName({ nickname: "", username: null })).toBe("Unknown editor")
  })

  it("writes the Brand › Project › Sub-folder path as far as it goes", () => {
    expect(breakdownPath({ brandName: "Ronda", projectName: "October launch", projectFolderName: "Edit" })).toBe(
      "Ronda › October launch › Edit"
    )
    expect(breakdownPath({ brandName: "Leo", projectName: null, projectFolderName: null })).toBe("Leo")
    expect(breakdownPath({ brandName: null, projectName: null, projectFolderName: null })).toBe("No brand")
  })

  it("labels unpaid reasons and changes in English, dropping unknown words", () => {
    expect(unpaidReasonLabels(["NEGATIVE_BASE", "NOT_A_MEMBER", "SOMETHING_NEW"])).toEqual([
      "Negative base",
      "No longer a member",
    ])
    expect(discrepancyKindLabels(["VALUE_CHANGED", "TASK_DELETED"])).toEqual(["Value changed", "Task deleted"])
  })

  it("shows a foreign payout with its rate, a dong one as the total", () => {
    expect(rateText("USD", 25400)).toBe("1 USD = 25.400 đ")
    expect(rateText("VND", 1)).toBeNull()
    expect(paidOutText(testPayment({ payoutCurrency: "USD", payoutAmount: 389.76, payoutRate: 25400 }))).toBe(
      "$389.76 at 1 USD = 25.400 đ"
    )
    expect(paidOutText(testPayment())).toBe("9.900.000 đ")
    expect(payoutEstimateText(testEditor({ payoutCurrency: "USD", payoutAmount: 389.76 }))).toBe("≈ $389.76")
    expect(payoutEstimateText(testEditor())).toBeNull()
  })

  it("exports the table as CSV without penalty or grade columns", () => {
    const csv = payrollCsv(
      [
        testEditor(),
        testEditor({
          userId: "u-x",
          nickname: "=HYPERLINK(1)",
          paymentStatus: "PAID",
          payment: testPayment({ baseSalary: 8500000, baseOverrideReason: "Redo", computedBase: 9000000 }),
        }),
      ],
      "September 2026"
    )
    const [header, first, second] = csv.split("\n")
    expect(header).not.toMatch(/Penalty/i)
    expect(header).not.toMatch(/"Rank"/)
    expect(header).toContain('"Bonus tier"')
    expect(first).toContain('"Rank 1"')
    expect(first).toContain('"Unpaid"')
    // A nickname that looks like a formula is made inert.
    expect(second).toContain(`"'=HYPERLINK(1)"`)
    expect(second).toContain('"Redo"')
    expect(second).toContain('"8500000"')
  })

  it("names the CSV after the period", () => {
    expect(payrollCsvFileName("September 2026")).toBe("payroll-september-2026.csv")
    expect(payrollCsvFileName("Tháng 9/2026")).toBe("payroll-thang-9-2026.csv")
    // QA S5 (BUG-S5-017): "đ" is the letter d, not punctuation to drop.
    expect(payrollCsvFileName("GPT-QA Kỳ lương B đẹp")).toBe("payroll-gpt-qa-ky-luong-b-dep.csv")
    expect(payrollCsvFileName("***")).toBe("payroll-period.csv")
  })
})
