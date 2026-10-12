import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api/client"
import { PORTAL_ERROR_MESSAGES, portalErrorMessage } from "@/lib/portal-errors"

describe("portalErrorMessage", () => {
  it("maps the portal's decision codes to English", () => {
    expect(portalErrorMessage(new ApiError(409, "Công việc này đã được duyệt trước đó", 1174), "fallback")).toBe(
      "This was already approved."
    )
    expect(portalErrorMessage(new ApiError(409, "Không ở trạng thái chờ bạn duyệt", 1175), "fallback")).toMatch(
      /isn't waiting for your review/
    )
  })

  it("explains rate limits whatever the code", () => {
    expect(portalErrorMessage(new ApiError(429, "Quá nhiều yêu cầu", 1999), "fallback")).toBe(
      "Too many attempts. Wait a minute and try again."
    )
  })

  it("falls back to the caller's English text for unknown codes and non-API errors", () => {
    expect(portalErrorMessage(new ApiError(500, "Lỗi hệ thống", 9999), "Please try again.")).toBe("Please try again.")
    expect(portalErrorMessage(new Error("Failed to fetch"), "Please try again.")).toBe("Please try again.")
  })

  it("never returns Vietnamese text", () => {
    for (const text of Object.values(PORTAL_ERROR_MESSAGES)) expect(text).not.toMatch(/[À-ỹ]/)
  })
})
