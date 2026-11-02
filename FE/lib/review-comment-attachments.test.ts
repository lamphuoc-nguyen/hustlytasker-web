import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { initiateGuestCommentAttachment } from "@/lib/api"
import { uploadGuestCommentAttachment, uploadMissing } from "@/lib/review-comment-attachments"

vi.mock("@/lib/api", () => ({ initiateGuestCommentAttachment: vi.fn(), initiateReviewCommentAttachment: vi.fn() }))

const file = (name: string) => new File(["x"], name, { type: "image/png" })
const input = (id: string) => ({ attachmentId: id, fileName: id, mimeType: "image/png" })

describe("uploadMissing", () => {
  it("uploads each file once, in order", async () => {
    const [a, b] = [file("a.png"), file("b.png")]
    const upload = vi.fn(async (f: File) => input(f.name))

    const result = await uploadMissing([a, b], new Map(), upload)

    expect(result.map((r) => r.attachmentId)).toEqual(["a.png", "b.png"])
    expect(upload).toHaveBeenCalledTimes(2)
  })

  it("after a failure, sending again uploads only what didn't make it", async () => {
    const [a, b] = [file("a.png"), file("b.png")]
    const uploaded = new Map()
    const upload = vi.fn(async (f: File) => input(f.name))
    upload.mockResolvedValueOnce(input("a.png")).mockRejectedValueOnce(new Error("dropped"))

    await expect(uploadMissing([a, b], uploaded, upload)).rejects.toThrow("dropped")
    const result = await uploadMissing([a, b], uploaded, upload)

    expect(result.map((r) => r.attachmentId)).toEqual(["a.png", "b.png"])
    expect(upload).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls.map(([f]) => f.name)).toEqual(["a.png", "b.png", "b.png"])
  })
})

describe("uploadGuestCommentAttachment", () => {
  beforeEach(() => {
    vi.mocked(initiateGuestCommentAttachment).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { attachmentId: "att", putUrl: "https://storage.test/put", mimeType: "image/png", expiresAt: "" },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("a PUT that never got an answer is named in words, and the comment is said to be safe", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")))

    await expect(uploadGuestCommentAttachment("s", file("still.png"))).rejects.toThrow(
      /^Couldn't upload "still\.png"\. .*Your comment is still here\.$/
    )
  })

  it("a PUT storage refused keeps its status, which is what tells two failures apart", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })))

    await expect(uploadGuestCommentAttachment("s", file("still.png"))).rejects.toThrow(
      `Couldn't upload "still.png" (storage answered 403).`
    )
  })
})
