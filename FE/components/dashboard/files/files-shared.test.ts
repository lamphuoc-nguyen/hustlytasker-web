import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api"
import { collectSubtree, describeError, isProcessing } from "@/components/dashboard/files/files-shared"

describe("collectSubtree", () => {
  const children = new Map<string, string[]>([
    ["a", ["b", "c"]],
    ["b", ["d"]],
    ["c", []],
  ])

  it("returns the ids given plus every folder under them", () => {
    expect(collectSubtree(["a"], children)).toEqual(new Set(["a", "b", "c", "d"]))
  })

  it("is the ids themselves when nothing is below them", () => {
    expect(collectSubtree(["d"], children)).toEqual(new Set(["d"]))
    expect(collectSubtree([], children)).toEqual(new Set())
  })

  it("terminates on a cycle rather than walking forever", () => {
    const looped = new Map<string, string[]>([
      ["a", ["b"]],
      ["b", ["a"]],
    ])
    expect(collectSubtree(["a"], looped)).toEqual(new Set(["a", "b"]))
  })
})

describe("isProcessing", () => {
  it("is true only while the pipeline still has work to do", () => {
    expect(isProcessing("UPLOADING")).toBe(true)
    expect(isProcessing("UPLOADED")).toBe(true)
    expect(isProcessing("PROCESSING")).toBe(true)
    expect(isProcessing("READY")).toBe(false)
    expect(isProcessing("FAILED")).toBe(false)
    expect(isProcessing(null)).toBe(false)
    expect(isProcessing(undefined)).toBe(false)
  })
})

describe("describeError", () => {
  it("prefers the English copy for a code the page can hit", () => {
    expect(describeError(new ApiError(409, "Tên đã tồn tại", 1316))).toBe(
      "An item with that name already exists in the destination folder."
    )
  })

  it("explains a rate limit even when the code is unmapped", () => {
    expect(describeError(new ApiError(429, "Too many", 9999))).toBe(
      "Too many requests. Wait a few minutes and try again."
    )
  })

  it("falls back to the error's own message, then to the caller's fallback", () => {
    expect(describeError(new Error("boom"), "fallback")).toBe("boom")
    expect(describeError(new Error(""), "fallback")).toBe("fallback")
    expect(describeError("a string", "fallback")).toBe("fallback")
    expect(describeError(null)).toBe("Something went wrong.")
  })
})
