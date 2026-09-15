/**
 * Browser-side orchestration for the F06 upload pipeline: ask the API for
 * presigned R2 URLs, PUT the file straight to R2 (bytes never touch our
 * server), then tell the API the upload is done.
 *
 * `initiateTaskUpload`/`completeReviewUpload` (lib/api/review.ts) are the two
 * calls to our own API; everything in between talks directly to R2.
 */

import { completeReviewUpload, initiateTaskUpload } from "@/lib/api"
import type { CompleteUploadRequestPart, InitiateUploadResponse } from "@/lib/api"

export interface UploadProgress {
  loadedBytes: number
  totalBytes: number
}

/** Thrown when a caller-supplied `AbortSignal` cancels the upload — distinguishes a deliberate cancel from a real failure. */
export class UploadAbortedError extends Error {
  constructor() {
    super("Upload cancelled.")
    this.name = "UploadAbortedError"
  }
}

/**
 * PUTs one part to its presigned URL via XMLHttpRequest (not fetch) so we get
 * real upload progress events. The ETag it resolves with is only usable if
 * the R2 bucket's CORS config exposes it cross-origin
 * (`Access-Control-Expose-Headers: ETag`) — without that, single-part
 * uploads still work (the backend confirms via a HEAD request instead), but
 * multipart uploads will fail at the complete step with a clear error below.
 */
function putPart(
  url: string,
  blob: Blob,
  contentType: string,
  onProgress: (loadedBytes: number) => void,
  signal?: AbortSignal,
): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadAbortedError())
      return
    }
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", contentType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ etag: xhr.getResponseHeader("ETag") })
      } else {
        reject(new Error(`Upload to storage failed (HTTP ${xhr.status}).`))
      }
    }
    xhr.onerror = () => reject(new Error("Network error while uploading."))
    xhr.onabort = () => reject(new UploadAbortedError())
    signal?.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(blob)
  })
}

/**
 * Runs the full initiate → PUT every part → complete sequence for one file
 * against a task's review folder. Resolves with the `initiate` response
 * (carries `assetId`/`versionId`/`uploadSessionId`) so the caller can start
 * polling `getReviewAssetForTask` for the encode to finish.
 *
 * Throws (and leaves the upload session open, so a retry can resume it with
 * a fresh call) on any network/storage failure — callers should catch and
 * offer to retry rather than silently swallowing it. Throws
 * `UploadAbortedError` specifically when `options.signal` fires — callers
 * should treat that as a deliberate cancel, not a failure to surface.
 */
export async function uploadFileForTaskReview(
  file: File,
  target: { workspaceId: string; taskId: string },
  onProgress?: (progress: UploadProgress) => void,
  options?: {
    signal?: AbortSignal
    /** Fires as soon as the session exists, so a caller can wire up cancel (`abortReviewUpload`) before any bytes are sent. */
    onSessionReady?: (uploadSessionId: string) => void
  },
): Promise<InitiateUploadResponse> {
  if (!file.type.startsWith("video/")) {
    throw new Error("Only video files can be submitted for review.")
  }

  const idempotencyKey = crypto.randomUUID()
  const { data: initiated } = await initiateTaskUpload(
    {
      workspaceId: target.workspaceId,
      taskId: target.taskId,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    },
    idempotencyKey,
  )
  options?.onSessionReady?.(initiated.uploadSessionId)

  const multipart = initiated.parts.length > 1
  const uploadedParts: CompleteUploadRequestPart[] = []
  let loadedBeforeCurrentPart = 0

  for (const part of initiated.parts) {
    if (options?.signal?.aborted) throw new UploadAbortedError()

    const start = (part.partNumber - 1) * initiated.partSizeBytes
    const end = Math.min(start + initiated.partSizeBytes, file.size)
    const chunk = file.slice(start, end)
    const loadedBase = loadedBeforeCurrentPart

    const { etag } = await putPart(
      part.url,
      chunk,
      file.type,
      (loaded) => {
        onProgress?.({ loadedBytes: loadedBase + loaded, totalBytes: file.size })
      },
      options?.signal,
    )

    if (multipart) {
      if (!etag) {
        throw new Error(
          `Upload succeeded but no ETag came back for part ${part.partNumber} of ${initiated.parts.length} — ` +
            "the storage bucket needs to expose the ETag header for multipart uploads to complete.",
        )
      }
      uploadedParts.push({ partNumber: part.partNumber, etag })
    }

    loadedBeforeCurrentPart += chunk.size
    onProgress?.({ loadedBytes: loadedBeforeCurrentPart, totalBytes: file.size })
  }

  if (options?.signal?.aborted) throw new UploadAbortedError()
  await completeReviewUpload(initiated.uploadSessionId, { parts: uploadedParts })
  return initiated
}
