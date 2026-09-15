/**
 * Turns a raw video URL (YouTube link, direct file link, Drive/Frame.io link,
 * ...) into what the task detail modal needs to render a clickable
 * thumbnail-style preview, YouTube-card style.
 */
export interface VideoPreviewInfo {
  url: string
  hostname: string
  thumbnailUrl: string | null
}

function extractYoutubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "")
  if (host === "youtu.be") return url.pathname.slice(1).split("/")[0] || null
  if (host === "youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") return url.searchParams.get("v")
    const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)
    if (match) return match[1]
  }
  return null
}

export function getVideoPreviewInfo(rawUrl: string | null | undefined): VideoPreviewInfo | null {
  const trimmed = rawUrl?.trim()
  if (!trimmed) return null

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null

  const youtubeId = extractYoutubeId(url)
  return {
    url: trimmed,
    hostname: url.hostname.replace(/^www\./, ""),
    thumbnailUrl: youtubeId ? `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg` : null,
  }
}
