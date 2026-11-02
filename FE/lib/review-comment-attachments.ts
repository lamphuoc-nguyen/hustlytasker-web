import { initiateGuestCommentAttachment, initiateReviewCommentAttachment } from "@/lib/api"
import type { InitiateReviewCommentAttachmentResponse, ReviewCommentAttachmentInput } from "@/lib/api"

/** What the backend accepts for review comment images. */
export const COMMENT_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
/** Voice notes (Timeliner's mic) — what browsers record and phones export. */
export const COMMENT_VOICE_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"]
export const COMMENT_ATTACHMENT_ACCEPT = COMMENT_ATTACHMENT_TYPES.join(",")
export const COMMENT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
export const COMMENT_ATTACHMENT_MAX_COUNT = 6
/** A comment that never got an answer: the browser's own words for that ("Failed to fetch") mean nothing to a reviewer. */
export const COMMENT_NOT_SENT = "Couldn't send your comment. Check your connection and try again. Your comment is still here."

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
  let response: Response
  try {
    response = await fetch(ticket.putUrl, {
      method: "PUT",
      headers: { "Content-Type": ticket.mimeType },
      body: file,
    })
  } catch {
    // Storage is another origin: a dropped connection, a CORS refusal and a 4xx without CORS headers all land here.
    throw new Error(`Couldn't upload "${file.name}". Check your connection and try again. Your comment is still here.`)
  }
  if (!response.ok) throw new Error(`Couldn't upload "${file.name}" (storage answered ${response.status}).`)
  const size = isVoiceNote(ticket.mimeType) ? {} : await imageSize(file)
  return { attachmentId: ticket.attachmentId, fileName: file.name, mimeType: ticket.mimeType, ...size }
}

/**
 * Uploads what isn't in `uploaded` yet, in order, and remembers each one there: sending again after a failure skips what
 * already reached storage, so a retry costs neither the bytes nor the hourly upload allowance.
 */
export async function uploadMissing(
  files: File[],
  uploaded: Map<File, ReviewCommentAttachmentInput>,
  upload: (file: File) => Promise<ReviewCommentAttachmentInput>
): Promise<ReviewCommentAttachmentInput[]> {
  const attachments: ReviewCommentAttachmentInput[] = []
  for (const file of files) {
    let attachment = uploaded.get(file)
    if (!attachment) {
      attachment = await upload(file)
      uploaded.set(file, attachment)
    }
    attachments.push(attachment)
  }
  return attachments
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
