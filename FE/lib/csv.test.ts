import { describe, expect, it } from "vitest"

import { csvCell, toCsv } from "./csv"

describe("csvCell", () => {
  it("quotes plain text and doubles embedded quotes", () => {
    expect(csvCell("QA Member 1")).toBe('"QA Member 1"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
  })

  it.each(["=HYPERLINK(\"https://evil.example\",\"x\")", "+1+1", "-cmd|' /C calc'!A0", "@SUM(A1:A2)", "\t=1", "\r=1"])(
    "neutralises a formula-looking cell: %s",
    (value) => {
      expect(csvCell(value).startsWith(`"'`)).toBe(true)
    }
  )

  it("leaves numbers, including negative ones, as numbers", () => {
    expect(csvCell("1500000")).toBe('"1500000"')
    expect(csvCell("-3")).toBe('"-3"')
    expect(csvCell("12.5")).toBe('"12.5"')
  })
})

describe("toCsv", () => {
  it("joins cells with commas and rows with newlines", () => {
    expect(toCsv([["Editor", "Penalty"], ["=evil()", "-2"]])).toBe('"Editor","Penalty"\n"\'=evil()","-2"')
  })
})
