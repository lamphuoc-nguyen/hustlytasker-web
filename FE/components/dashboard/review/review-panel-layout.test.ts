import { describe, expect, it } from "vitest"

import { reviewPanelCollapseClass } from "@/components/dashboard/review/review-panel-layout"

describe("reviewPanelCollapseClass", () => {
  it("hides a collapsed panel only from lg up, where its toggle is", () => {
    expect(reviewPanelCollapseClass(true)).toBe("lg:hidden")
    expect(reviewPanelCollapseClass(true)?.split(" ")).not.toContain("hidden")
  })

  it("leaves an open panel alone", () => {
    expect(reviewPanelCollapseClass(false)).toBeUndefined()
  })
})
