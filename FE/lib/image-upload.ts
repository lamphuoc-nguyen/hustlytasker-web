/** Image types the backend's media pipeline accepts (ImageMagickMediaService.ALLOWED_MIME). */
export const UPLOAD_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/avif",
]

export const UPLOAD_IMAGE_TYPES_LABEL = "JPG, PNG, WebP, HEIC or AVIF"

/** Size caps per image kind (backend ImageVariant). */
export const IMAGE_MAX_BYTES = {
  avatar: 10 * 1024 * 1024,
  paymentQr: 4 * 1024 * 1024,
  teamBanner: 10 * 1024 * 1024,
  teamLogo: 5 * 1024 * 1024,
} as const

/** Why the backend would reject this file, or null if it can be sent. */
export function checkImageUpload(file: File, maxBytes: number): string | null {
  // Some browsers leave HEIC types blank — let the server decide those.
  if (file.type && !UPLOAD_IMAGE_TYPES.includes(file.type)) {
    return `Use a ${UPLOAD_IMAGE_TYPES_LABEL} image.`
  }
  if (file.size > maxBytes) {
    return `That image is over ${Math.round(maxBytes / (1024 * 1024))} MB.`
  }
  return null
}
