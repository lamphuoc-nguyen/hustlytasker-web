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

/**
 * A YouTube watch/embed/shorts link inside a raw string, with or without a protocol.
 *
 * <p>This is the *classifying* matcher: it answers "does this row earn a video badge?"
 * without needing a parseable URL, which is what someone pasting `youtu.be/abc` into a
 * delivery-link field actually gives us. `getVideoPreviewInfo` above parses the URL
 * properly instead, because it needs the hostname as well as the id.
 */
const YOUTUBE_LINK_PATTERN =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/

export function getYouTubeVideoId(url: string): string | null {
  return url.match(YOUTUBE_LINK_PATTERN)?.[1] ?? null
}

/** A link straight to a video file the browser can play itself. */
export function looksLikeVideoFile(url: string): boolean {
  return /\.(mp4|webm|ogv|mov|m4v)(?:[?#]|$)/i.test(url)
}

/** Either of the two shapes above — "is there a video behind this link at all?". */
export function looksLikeVideoLink(url: string | null | undefined): boolean {
  if (!url) return false
  return YOUTUBE_LINK_PATTERN.test(url) || looksLikeVideoFile(url)
}

/** Signed Mux poster — `thumbnailToken` is only issued for READY videos (Files tiles, project task rows). */
export function muxThumbnailUrl(playbackId: string, thumbnailToken: string): string {
  return `https://image.mux.com/${encodeURIComponent(playbackId)}/thumbnail.jpg?token=${encodeURIComponent(thumbnailToken)}`
}
