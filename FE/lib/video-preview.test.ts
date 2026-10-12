import { describe, expect, it } from "vitest"

import {
  getVideoPreviewInfo,
  getYouTubeVideoId,
  looksLikeVideoFile,
  looksLikeVideoLink,
} from "@/lib/video-preview"

describe("getYouTubeVideoId", () => {
  it("reads the id out of the link shapes YouTube hands out", () => {
    expect(getYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(getYouTubeVideoId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(getYouTubeVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
    expect(getYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
  })

  it("still matches when someone pastes the link without a protocol", () => {
    expect(getYouTubeVideoId("youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
  })

  it("returns null for anything else", () => {
    expect(getYouTubeVideoId("https://example.com/video.mp4")).toBeNull()
    expect(getYouTubeVideoId("")).toBeNull()
  })
})

describe("looksLikeVideoFile", () => {
  it("matches a link straight to a playable file, query string and all", () => {
    expect(looksLikeVideoFile("https://cdn.example.com/cut.mp4")).toBe(true)
    expect(looksLikeVideoFile("https://cdn.example.com/cut.MOV?token=abc")).toBe(true)
    expect(looksLikeVideoFile("https://cdn.example.com/cut.webm#t=3")).toBe(true)
  })

  it("does not match a file that only mentions a video extension", () => {
    expect(looksLikeVideoFile("https://example.com/notes.pdf")).toBe(false)
    expect(looksLikeVideoFile("https://example.com/mp4-guide")).toBe(false)
  })
})

describe("looksLikeVideoLink", () => {
  it("covers both shapes and survives an absent link", () => {
    expect(looksLikeVideoLink("https://youtu.be/dQw4w9WgXcQ")).toBe(true)
    expect(looksLikeVideoLink("https://cdn.example.com/cut.mp4")).toBe(true)
    expect(looksLikeVideoLink("https://drive.google.com/file/d/abc/view")).toBe(false)
    expect(looksLikeVideoLink(null)).toBe(false)
    expect(looksLikeVideoLink(undefined)).toBe(false)
    expect(looksLikeVideoLink("")).toBe(false)
  })
})

describe("getVideoPreviewInfo", () => {
  it("builds a YouTube thumbnail from a parseable link", () => {
    expect(getVideoPreviewInfo("https://youtu.be/dQw4w9WgXcQ")).toEqual({
      url: "https://youtu.be/dQw4w9WgXcQ",
      hostname: "youtu.be",
      thumbnailUrl: "https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    })
  })

  it("keeps a non-YouTube link but has no thumbnail for it", () => {
    expect(getVideoPreviewInfo("https://www.frame.io/presentation/abc")).toEqual({
      url: "https://www.frame.io/presentation/abc",
      hostname: "frame.io",
      thumbnailUrl: null,
    })
  })

  it("refuses anything that is not an http(s) URL", () => {
    expect(getVideoPreviewInfo("not a url")).toBeNull()
    expect(getVideoPreviewInfo("javascript:alert(1)")).toBeNull()
    expect(getVideoPreviewInfo("")).toBeNull()
    expect(getVideoPreviewInfo(null)).toBeNull()
  })
})
