import { describe, expect, it } from "vitest"

import { OVERDUE_PAY_NOTE, overdueNotCountedText } from "@/components/dashboard/pending-pay-format"

describe("overdueNotCountedText", () => {
  it("counts the Overdue tasks left out of pending pay", () => {
    expect(overdueNotCountedText(1, "500.000 đ")).toBe("1 overdue task (500.000 đ) not counted")
    expect(overdueNotCountedText(3, "$120")).toBe("3 overdue tasks ($120) not counted")
  })

  it("says nothing when there are none", () => {
    expect(overdueNotCountedText(0, "0 đ")).toBeNull()
    expect(overdueNotCountedText(null, "0 đ")).toBeNull()
    expect(overdueNotCountedText(undefined, "0 đ")).toBeNull()
  })

  it("keeps the owner's wording", () => {
    expect(OVERDUE_PAY_NOTE).toBe(
      "Overdue tasks aren't counted in pending pay until a manager moves them back into the flow."
    )
  })
})
