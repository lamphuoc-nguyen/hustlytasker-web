import { describe, expect, it } from "vitest"

import { actionLabel, targetLabel } from "@/components/dashboard/audit-log-view"

describe("audit log labels", () => {
  it("shows member access changes in English, not as raw identifiers", () => {
    expect(actionLabel("member.access_changed")).toBe("Changed a member's access")
    expect(targetLabel("MemberAccess")).toBe("Member access")
  })

  it("falls back to a readable event name and the raw target type for unknown entries", () => {
    expect(actionLabel("crm.something_new")).toBe("Something new")
    expect(targetLabel("SomethingNew")).toBe("SomethingNew")
  })
})
