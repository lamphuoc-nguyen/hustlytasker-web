import { describe, expect, it } from "vitest"

import { canWritePayroll } from "@/lib/access"

describe("canWritePayroll (PAYROLL-WRITE: workspace admin and team admin)", () => {
  it("needs a workspace owner or admin who is also a team owner or admin", () => {
    expect(canWritePayroll("OWNER", "OWNER")).toBe(true)
    expect(canWritePayroll("ADMIN", "ADMIN")).toBe(true)
    expect(canWritePayroll("ADMIN", "USER")).toBe(false)
    expect(canWritePayroll("MEMBER", "OWNER")).toBe(false)
    expect(canWritePayroll(null, "OWNER")).toBe(false)
  })

  it("lets the server decide when the team role is unknown", () => {
    expect(canWritePayroll("OWNER", null)).toBe(true)
    expect(canWritePayroll("OWNER", undefined)).toBe(true)
    expect(canWritePayroll("MEMBER", null)).toBe(false)
  })
})
