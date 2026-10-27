import { describe, expect, it } from "vitest"

import { fitScale, stepZoom, zoomScale } from "./paper-metrics"
import {
  firstUnprintableChar,
  formatSheetAmount,
  formatSheetDate,
  percentLabel,
  roundHalfUp,
  sheetDueLabel,
  sheetLines,
} from "./sheet-format"

describe("sheet format (what the PDF prints)", () => {
  it("money as <currency><amount> with 2 decimals and no grouping", () => {
    expect(formatSheetAmount("$", 1069.2)).toBe("$1069.20")
    expect(formatSheetAmount("USD", 45)).toBe("USD45.00")
  })

  // QA S5 (BUG-S5-021): an invoice issued from a billing profile with an empty Currency froze none, and the sheet, the
  // PDF and the portal printed bare numbers beside an action bar reading "$150". Blank = USD, as everywhere else.
  it("prints the dollar sign when the invoice has no currency of its own", () => {
    expect(formatSheetAmount(null, 1.005)).toBe("$1.01")
    expect(formatSheetAmount("", 400.13)).toBe("$400.13")
    expect(formatSheetAmount("  ", 50)).toBe("$50.00")
  })

  it("the dong as \"1.500.000 đ\" — whole units, dots every three, đ after (owner decision 2026-10-20)", () => {
    expect(formatSheetAmount("VND", 1500000)).toBe("1.500.000 đ")
    expect(formatSheetAmount("VND", 1250000.5)).toBe("1.250.001 đ") // HALF_UP, like the server
    expect(formatSheetAmount("VND", 0)).toBe("0 đ")
    expect(formatSheetAmount("VND", 999)).toBe("999 đ")
    // However the dong was written in a billing profile or an older invoice.
    for (const dong of ["₫", "đ", "VNĐ", "vnd"]) expect(formatSheetAmount(dong, 45000)).toBe("45.000 đ")
    // Every other currency unchanged.
    expect(formatSheetAmount("€", 1500000)).toBe("€1500000.00")
  })

  it("dates as dd/MM/yyyy, percents without trailing zeros, the due label upper-cased", () => {
    expect(formatSheetDate("2026-10-19T00:00:00")).toBe("19/10/2026")
    expect(formatSheetDate("")).toBe("")
    expect(percentLabel(10)).toBe("10%")
    expect(percentLabel(7.5)).toBe("7.5%")
    expect(sheetDueLabel(" pay by ")).toBe("PAY BY")
    expect(sheetDueLabel("")).toBe("DUE DATE")
  })

  it("multi-line text prints its non-blank lines, trimmed", () => {
    expect(sheetLines("  a \n\n b\n")).toEqual(["a", "b"])
    expect(sheetLines("   ")).toEqual([])
  })

  it("finds the first character the embedded Noto Sans can't print", () => {
    // Vietnamese, the dong sign and the usual punctuation print since the PDF embeds Noto Sans (finding 17).
    expect(firstUnprintableChar("Café — “quoted” €")).toBeNull()
    expect(firstUnprintableChar("Hà Nội")).toBeNull()
    expect(firstUnprintableChar("1.000 ₫ · Đặng Thị Hồng · NGUYỄN VĂN ĐỨC")).toBeNull()
    expect(firstUnprintableChar("Ελληνικά, Кириллица, ₩ ₹ ₺")).toBeNull()
    expect(firstUnprintableChar("Tab\there\nnext line")).toBeNull()
    // What the font lacks is still dropped by the PDF: emoji (a surrogate pair, reported whole), CJK, Thai.
    expect(firstUnprintableChar("Thanks 🙏 a lot")).toBe("🙏")
    expect(firstUnprintableChar("東京 office")).toBe("東")
    expect(firstUnprintableChar("ราคา ฿100")).toBe("ร")
    expect(firstUnprintableChar(null)).toBeNull()
  })

  it("rounds half up", () => {
    expect(roundHalfUp(2.675, 2)).toBe(2.68)
    expect(roundHalfUp(0.5, 0)).toBe(1)
  })
})

describe("paper zoom", () => {
  it("fits the canvas up to 125%, and a phone's narrow canvas too", () => {
    expect(fitScale(0)).toBe(1)
    expect(fitScale(880)).toBe(1)
    expect(fitScale(2000)).toBe(1.25)
    // 390 px phone: the whole width shows (≈0.4), not a cut-off 50%.
    expect(fitScale(390) * 816 + 64).toBeLessThanOrEqual(390)
    expect(fitScale(100)).toBe(0.3)
  })

  it("steps through the fixed list, starting from the fit scale", () => {
    expect(stepZoom("1", 0, 1)).toBe("1.25")
    expect(stepZoom("0.5", 0, -1)).toBe("0.5")
    expect(stepZoom("fit", 880, 1)).toBe("1.25")
    expect(zoomScale("fit", 880)).toBe(1)
  })
})
