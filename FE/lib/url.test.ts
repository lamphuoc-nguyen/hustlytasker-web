import { describe, expect, it } from "vitest"

import { isHttpUrl } from "./url"

describe("isHttpUrl", () => {
  it("accepts http and https addresses", () => {
    expect(isHttpUrl("https://drive.google.com/file/d/abc")).toBe(true)
    expect(isHttpUrl("  http://example.com  ")).toBe(true)
  })

  it.each(["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "drive.google.com/x", "not a link", ""])(
    "rejects %s",
    (value) => {
      expect(isHttpUrl(value)).toBe(false)
    }
  )
})
