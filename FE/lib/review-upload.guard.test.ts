import { afterEach, describe, expect, it, vi } from "vitest"

import { uploadFileForTaskReview } from "@/lib/review-upload"

// BUG-S4-004: a PDF is refused before anything is sent, so the page must never promise PDFs for a task's review upload.

describe("uploadFileForTaskReview — what can be submitted", () => {
  afterEach(() => vi.restoreAllMocks())

  it("refuses a PDF at once, without a single request or progress report", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const onProgress = vi.fn()
    const pdf = new File(["%PDF-1.7"], "brief.pdf", { type: "application/pdf" })

    await expect(uploadFileForTaskReview(pdf, { workspaceId: "ws", taskId: "t" }, onProgress)).rejects.toThrow(
      "Only video files can be submitted for review."
    )
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(onProgress).not.toHaveBeenCalled()
  })

  it("refuses an image the same way", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const png = new File(["x"], "frame.png", { type: "image/png" })

    await expect(uploadFileForTaskReview(png, { workspaceId: "ws", taskId: "t" })).rejects.toThrow(
      "Only video files can be submitted for review."
    )
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
