import { describe, expect, it } from "vitest"

import { formatBytes } from "@/lib/format-bytes"

describe("formatBytes", () => {
  it("shows whole bytes below a kilobyte", () => {
    expect(formatBytes(512)).toBe("512 B")
  })

  it("keeps one decimal while the number is small, and drops it once it is not", () => {
    expect(formatBytes(1024)).toBe("1.0 KB")
    expect(formatBytes(1536)).toBe("1.5 KB")
    expect(formatBytes(15 * 1024 * 1024)).toBe("15 MB")
  })

  it("answers zero and nonsense with 0 B rather than NaN or -Infinity", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(-1)).toBe("0 B")
  })

  it("stops at terabytes instead of running off the end of the unit list", () => {
    expect(formatBytes(1024 ** 5)).toBe("1024 TB")
  })
})
