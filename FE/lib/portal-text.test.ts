import { describe, expect, it } from "vitest"

import { decodePortalText } from "./portal-text"

describe("decodePortalText", () => {
  it("undoes the API's HTML escaping of what a client typed", () => {
    expect(decodePortalText("Tom &amp; Jerry &lt;3 &gt; &quot;cut&quot; it&#39;s")).toBe(`Tom & Jerry <3 > "cut" it's`)
  })

  it("decodes once: a typed entity stays as typed", () => {
    expect(decodePortalText("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;")
  })

  it("leaves plain text, Vietnamese and empty values alone", () => {
    expect(decodePortalText("Cảnh quay khách gửi")).toBe("Cảnh quay khách gửi")
    expect(decodePortalText(null)).toBeNull()
    expect(decodePortalText(undefined)).toBeUndefined()
    expect(decodePortalText("")).toBe("")
  })
})
