import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api/client"
import { describeTaskUploadError } from "@/lib/review-upload"

// Video-review R6 — "New version" on the task review page names the task's own file, so the server can now refuse it
// with 1327 / 1328; the page must say so in English, never with the backend's Vietnamese text.

describe("describeTaskUploadError", () => {
  it("words the R6 refusals in English", () => {
    expect(describeTaskUploadError(new ApiError(400, "Chỉ chọn một đích upload", 1327))).toBe(
      "This file can't take a new version here. Reload the page and try again."
    )
    expect(describeTaskUploadError(new ApiError(409, "Version mới phải cùng loại", 1328))).toBe(
      "A new version has to be the same kind of file (video, image or PDF)."
    )
    expect(describeTaskUploadError(new ApiError(409, "Phiên upload đã đổi trạng thái", 1146))).toBe(
      "Another upload changed this file at the same moment. Try again."
    )
  })

  it("never shows the backend's text for an unlisted code", () => {
    expect(describeTaskUploadError(new ApiError(500, "Lỗi hệ thống", 9999))).toBe("Upload failed. Try again.")
    expect(describeTaskUploadError(new ApiError(403, "Không có quyền", 1103))).toBe("You don't have access to this workspace.")
  })

  it("keeps this module's own English messages", () => {
    expect(describeTaskUploadError(new Error("Only video files can be submitted for review."))).toBe(
      "Only video files can be submitted for review."
    )
    expect(describeTaskUploadError("nope")).toBe("Upload failed. Try again.")
  })
})
