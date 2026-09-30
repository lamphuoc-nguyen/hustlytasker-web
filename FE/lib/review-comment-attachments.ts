import { initiateGuestCommentAttachment, initiateReviewCommentAttachment } from "@/lib/api"
import type { InitiateReviewCommentAttachmentResponse, ReviewCommentAttachmentInput } from "@/lib/api"

/** What the backend accepts for review comment images. */
export const COMMENT_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
/** Voice notes (Timeliner's mic) — what browsers record and phones export. */
export const COMMENT_VOICE_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]
export const COMMENT_ATTACHMENT_ACCEPT = COMMENT_ATTACHMENT_TYPES.join(",")
export const COMMENT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
export const COMMENT_ATTACHMENT_MAX_COUNT = 6

/** "audio/webm;codecs=opus" → "audio/webm". */
function baseMime(type: string) {
  return type.split(";")[0].trim().toLowerCase()
}

/** A voice note rather than an image — by its mime type. */
export function isVoiceNote(mimeType: string | null | undefined) {
  return !!mimeType && baseMime(mimeType).startsWith("audio/")
}

/** Why a picked file can't be attached, or `null` if it can. */
export function commentAttachmentProblem(file: File): string | null {
  const type = baseMime(file.type)
  if (!COMMENT_ATTACHMENT_TYPES.includes(type) && !COMMENT_VOICE_TYPES.includes(type)) {
    return `"${file.name}" isn't a JPEG, PNG, WebP or GIF image or a voice note.`
  }
  if (file.size > COMMENT_ATTACHMENT_MAX_BYTES) return `"${file.name}" is over 10 MB.`
  return null
}

async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  try {
    const bitmap = await createImageBitmap(file)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    // Dimensions are optional; the comment still posts without them.
    return {}
  }
}

/** PUTs the file straight to storage with its ticket (the bytes never pass through our API). */
async function putAttachment(
  file: File,
  ticket: InitiateReviewCommentAttachmentResponse
): Promise<ReviewCommentAttachmentInput> {
  const response = await fetch(ticket.putUrl, {
    method: "PUT",
    headers: { "Content-Type": ticket.mimeType },
    body: file,
  })
  if (!response.ok) throw new Error(`Couldn't upload "${file.name}" (storage answered ${response.status}).`)
  const size = isVoiceNote(ticket.mimeType) ? {} : await imageSize(file)
  return { attachmentId: ticket.attachmentId, fileName: file.name, mimeType: ticket.mimeType, ...size }
}

/** Uploads one image for a staff comment. Nothing is attached until the comment itself is created. */
export async function uploadCommentAttachment(
  workspaceId: string,
  file: File
): Promise<ReviewCommentAttachmentInput> {
  const { data: ticket } = await initiateReviewCommentAttachment({
    workspaceId,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  })
  return putAttachment(file, ticket)
}

/** Same, for a guest on a review link — uses the guest session stored for that link. */
export async function uploadGuestCommentAttachment(slug: string, file: File): Promise<ReviewCommentAttachmentInput> {
  const { data: ticket } = await initiateGuestCommentAttachment(slug, {
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  })
  return putAttachment(file, ticket)
}
