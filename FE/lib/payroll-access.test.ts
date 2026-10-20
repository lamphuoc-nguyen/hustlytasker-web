import { describe, expect, it } from "vitest"

import type { AccessMode, MyAccessResponse, ProfileRole } from "@/lib/api"
import { canReadPayroll } from "./payroll-access"

/** Access with only VIEW_MONEY set — the one permission the reader rule reads. */
function access(moneyMode: AccessMode, clientIds: number[] = []): MyAccessResponse {
  return {
    role: "MEMBER",
    businessRole: "EDITOR",
    permissions: { VIEW_MONEY: { mode: moneyMode, clientIds, source: "ROLE_DEFAULT" } },
    managedProjectIds: [],
    delegation: null,
  } as unknown as MyAccessResponse
}

const MODES: AccessMode[] = ["OFF", "OWN", "PROJECTS", "WORKSPACE"]

// Mirrors API payroll/util/PayrollAccessGuard.requirePayrollReader: Profile OWNER/ADMIN AND VIEW_MONEY = WORKSPACE.
describe("canReadPayroll — the agency role × board Money matrix", () => {
  it.each(MODES)("an agency OWNER reads Salary only with Money on the whole board (%s)", (mode) => {
    expect(canReadPayroll({ profileRole: "OWNER", access: access(mode, [7]) })).toBe(mode === "WORKSPACE")
  })

  it.each(MODES)("an agency ADMIN reads Salary only with Money on the whole board (%s)", (mode) => {
    expect(canReadPayroll({ profileRole: "ADMIN", access: access(mode, [7]) })).toBe(mode === "WORKSPACE")
  })

  it.each(["USER", "CLIENT"] as ProfileRole[])("a %s of the agency is never a reader, whatever Money says", (role) => {
    for (const mode of MODES) {
      expect(canReadPayroll({ profileRole: role, access: access(mode) })).toBe(false)
    }
    // Known at once: no need to wait for the access read.
    expect(canReadPayroll({ profileRole: role, access: null })).toBe(false)
  })

  it("an agency OWNER/ADMIN whose access hasn't arrived (or failed) is unknown, never a reader", () => {
    expect(canReadPayroll({ profileRole: "OWNER", access: null })).toBe("unknown")
    expect(canReadPayroll({ profileRole: "ADMIN", access: undefined })).toBe("unknown")
  })

  it("an unknown agency role is unknown, even with Money on the whole board", () => {
    expect(canReadPayroll({ profileRole: null, access: access("WORKSPACE") })).toBe("unknown")
    expect(canReadPayroll({ profileRole: undefined, access: null })).toBe("unknown")
  })

  it("an access answer without VIEW_MONEY is not a reader", () => {
    const noMoney = { ...access("WORKSPACE"), permissions: {} } as unknown as MyAccessResponse
    expect(canReadPayroll({ profileRole: "OWNER", access: noMoney })).toBe(false)
  })
})
