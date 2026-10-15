/**
 * Browser-side orchestration for the F06 upload pipeline: ask the API for
 * presigned R2 URLs, PUT the file straight to R2 (bytes never touch our
 * server), then tell the API the upload is done.
 *
 * `initiateTaskUpload`/`initiateReviewUpload`/`completeReviewUpload`
 * (lib/api/review.ts) are the calls to our own API; everything in between
 * talks directly to R2.
 */

import { abortReviewUpload, completeReviewUpload, initiateReviewUpload, initiateTaskUpload } from "@/lib/api"
import type { CompleteUploadRequestPart, InitiateUploadResponse, ReviewUploadIntent } from "@/lib/api"
import { ApiError } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api-error-messages"

export interface UploadProgress {
  loadedBytes: number
  totalBytes: number
}

export interface UploadOptions {
  signal?: AbortSignal
  /** Fires as soon as the session exists, so a caller can wire up cancel (`abortReviewUpload`) before any bytes are sent. */
  onSessionReady?: (uploadSessionId: string) => void
  /**
   * Video-review R6 (V14): the Idempotency-Key, made ONCE per queued file and passed again by Retry — the server then
   * re-signs the same session instead of opening a second one, so a lost response never turns into a duplicate file or
   * version. Omitted = a fresh key per call (the behaviour before R6).
   */
  idempotencyKey?: string
  /**
   * Keep the server session open when the upload fails (instead of aborting it), so a Retry with the same
   * `idempotencyKey` can resume it. The caller then owns the cleanup (`abortReviewUpload`) when the user gives up.
   */
  keepSessionOnFailure?: boolean
}

/** Thrown when a caller-supplied `AbortSignal` cancels the upload — distinguishes a deliberate cancel from a real failure. */
export class UploadAbortedError extends Error {
  constructor() {
    super("Upload cancelled.")
    this.name = "UploadAbortedError"
  }
}

/** The review pipeline only takes images and videos — anything else is rejected with 1149 at initiate. */
export function isReviewUploadable(file: File): boolean {
  return file.type.startsWith("video/") || file.type.startsWith("image/")
}

/**
 * Part PUTs in flight at once across EVERY upload on the page, not per file — the Files page already runs several
 * files in parallel, and a per-file cap would multiply into more connections to R2 than the browser will open anyway.
 */
const MAX_CONCURRENT_PARTS = 6
/** Tries per part before the whole upload fails. Only transient failures are retried — see `PartUploadError`. */
const MAX_PART_ATTEMPTS = 4
/** Wait before the first retry of a part; doubles on each further retry (1s, 2s, 4s). */
const RETRY_BASE_DELAY_MS = 1000

/** A part PUT that failed. `retryable` is true for network errors, 5xx, 408 and 429 — not for e.g. a 403 expired signature. */
class PartUploadError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message)
    this.name = "PartUploadError"
  }
}

let activePartPuts = 0
const waitingForPartSlot: Array<() => void> = []

/** Resolves once a part PUT may start under `MAX_CONCURRENT_PARTS`; rejects with `UploadAbortedError` if cancelled while queued. */
function acquirePartSlot(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new UploadAbortedError())
  if (activePartPuts < MAX_CONCURRENT_PARTS) {
    activePartPuts++
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const grant = () => {
      signal?.removeEventListener("abort", onAbort)
      activePartPuts++
      resolve()
    }
    const onAbort = () => {
      const index = waitingForPartSlot.indexOf(grant)
      if (index !== -1) waitingForPartSlot.splice(index, 1)
      reject(new UploadAbortedError())
    }
    waitingForPartSlot.push(grant)
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

function releasePartSlot() {
  activePartPuts--
  waitingForPartSlot.shift()?.()
}

function waitBeforeRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadAbortedError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new UploadAbortedError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    signal?.addEventListener("abort", onAbort, { once: true })
  })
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
    const onAbort = () => xhr.abort()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", contentType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ etag: xhr.getResponseHeader("ETag") })
      } else {
        const retryable = xhr.status >= 500 || xhr.status === 408 || xhr.status === 429
        reject(new PartUploadError(`Upload to storage failed (HTTP ${xhr.status}).`, retryable))
      }
    }
    xhr.onerror = () => reject(new PartUploadError("Network error while uploading.", true))
    xhr.onabort = () => reject(new UploadAbortedError())
    // Every part of a file shares one signal — drop the listener once this PUT settles so they don't pile up on it.
    xhr.onloadend = () => signal?.removeEventListener("abort", onAbort)
    signal?.addEventListener("abort", onAbort, { once: true })
    xhr.send(blob)
  })
}

/**
 * `putPart` under the shared concurrency cap, retrying transient failures with backoff. The slot is released while
 * waiting to retry so a flaky part doesn't hold up the others. Re-PUTting the same part number just replaces it on R2.
 */
async function putPartWithRetry(
  url: string,
  blob: Blob,
  contentType: string,
  onProgress: (loadedBytes: number) => void,
  signal?: AbortSignal,
): Promise<string | null> {
  for (let attempt = 1; ; attempt++) {
    await acquirePartSlot(signal)
    try {
      const { etag } = await putPart(url, blob, contentType, onProgress, signal)
      return etag
    } catch (err) {
      if (!(err instanceof PartUploadError) || !err.retryable || attempt >= MAX_PART_ATTEMPTS) throw err
    } finally {
      releasePartSlot()
    }
    onProgress(0)
    await waitBeforeRetry(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), signal)
  }
}

/**
 * PUT every part of an already-initiated session, then complete it. Shared by
 * the task hand-off and the plain library upload — only the initiate call differs.
 *
 * Parts go up in parallel (bounded by `MAX_CONCURRENT_PARTS` across the whole
 * page) and each is retried on transient failures. If a part fails for good,
 * the rest are cancelled and that part's error is what gets thrown.
 */
async function sendPartsAndComplete(
  file: File,
  initiated: InitiateUploadResponse,
  onProgress?: (progress: UploadProgress) => void,
  options?: UploadOptions,
): Promise<InitiateUploadResponse> {
  options?.onSessionReady?.(initiated.uploadSessionId)

  const multipart = initiated.parts.length > 1
  const uploadedParts: CompleteUploadRequestPart[] = new Array(initiated.parts.length)
  const loadedByPart: number[] = new Array(initiated.parts.length).fill(0)
  let loadedBytes = 0
  const setPartLoaded = (index: number, bytes: number) => {
    loadedBytes += bytes - loadedByPart[index]
    loadedByPart[index] = bytes
    onProgress?.({ loadedBytes, totalBytes: file.size })
  }

  // One signal for this file's parts: the caller's cancel, or a part failing for good, stops all of them.
  const partsController = new AbortController()
  const abortParts = () => partsController.abort()
  if (options?.signal?.aborted) abortParts()
  options?.signal?.addEventListener("abort", abortParts, { once: true })
  let failure: unknown = null

  const pending = [...initiated.parts]
  const sendPending = async () => {
    for (let part = pending.shift(); part && !partsController.signal.aborted; part = pending.shift()) {
      const index = part.partNumber - 1
      const start = index * initiated.partSizeBytes
      const chunk = file.slice(start, Math.min(start + initiated.partSizeBytes, file.size))
      try {
        const etag = await putPartWithRetry(
          part.url,
          chunk,
          file.type,
          (loaded) => setPartLoaded(index, loaded),
          partsController.signal,
        )
        if (multipart && !etag) {
          throw new Error(
            `Upload succeeded but no ETag came back for part ${part.partNumber} of ${initiated.parts.length} — ` +
              "the storage bucket needs to expose the ETag header for multipart uploads to complete.",
          )
        }
        if (etag) uploadedParts[index] = { partNumber: part.partNumber, etag }
        setPartLoaded(index, chunk.size)
      } catch (err) {
        // The first failure is the real cause; the parts cancelled because of it only reject with UploadAbortedError.
        if (failure === null) failure = err
        abortParts()
        return
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_PARTS, pending.length) }, sendPending))
  } finally {
    options?.signal?.removeEventListener("abort", abortParts)
  }

  if (options?.signal?.aborted) throw new UploadAbortedError()
  try {
    if (failure !== null) throw failure
    await completeReviewUpload(initiated.uploadSessionId, { parts: multipart ? uploadedParts : [] })
  } catch (err) {
    if (!options?.keepSessionOnFailure) releaseFailedSession(initiated.uploadSessionId)
    throw err
  }
  return initiated
}

/**
 * Best-effort: tells the API an upload failed for good, so its version turns FAILED now. Left alone it stays
 * UPLOADING — "Uploading…" on the task's review video — until the janitor expires the session about a day later.
 * Only for real failures: a caller's cancel already releases the session itself. Not awaited, so the caller's error
 * isn't held up by another request over the same connection that may be why the upload failed.
 */
function releaseFailedSession(uploadSessionId: string) {
  abortReviewUpload(uploadSessionId).catch(() => {
    // The session still expires on its own.
  })
}

/**
 * Runs the full initiate → PUT every part → complete sequence for one file
 * against a task's review folder. Resolves with the `initiate` response
 * (carries `assetId`/`versionId`/`uploadSessionId`) so the caller can start
 * polling `getReviewAssetForTask` for the encode to finish.
 *
 * Transient part failures are retried internally, so a throw means the upload
 * really failed — callers should catch and offer to retry rather than silently
 * swallowing it. A fresh call starts a new session (and re-sends every part);
 * the abandoned session expires on its own. Throws
 * `UploadAbortedError` specifically when `options.signal` fires — callers
 * should treat that as a deliberate cancel, not a failure to surface.
 */
export async function uploadFileForTaskReview(
  file: File,
  /**
   * `assetId` (video-review R6): the task's own output this file is the next version of — the review page's
   * "New version" — so a different file name still stacks onto it. Omitted = the task folder's usual name match.
   */
  target: { workspaceId: string; taskId: string; assetId?: string | null },
  onProgress?: (progress: UploadProgress) => void,
  options?: UploadOptions,
): Promise<InitiateUploadResponse> {
  if (!file.type.startsWith("video/")) {
    throw new Error("Only video files can be submitted for review.")
  }

  const { data: initiated } = await initiateTaskUpload(
    {
      workspaceId: target.workspaceId,
      taskId: target.taskId,
      ...(target.assetId ? { assetId: target.assetId } : {}),
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    },
    options?.idempotencyKey ?? crypto.randomUUID(),
  )
  return sendPartsAndComplete(file, initiated, onProgress, options)
}

/**
 * Same sequence as `uploadFileForTaskReview`, but a plain library upload (F06 C1) for the Files page.
 *
 * Video-review R6 (V14) — the target and the intent are explicit:
 * - `intent: "NEW_ASSET"` (+ `folderId`, or none for the root) is always a new file there; a taken name gets " (n)".
 * - `intent: "NEW_VERSION"` + `assetId` adds a version to that file whatever the new file is called.
 * - No intent and no target keeps the old behaviour: the workspace root, where a same-named file gets a new version.
 */
export async function uploadFileToReviewLibrary(
  file: File,
  target: { workspaceId: string; folderId?: string | null; assetId?: string | null; intent?: ReviewUploadIntent },
  onProgress?: (progress: UploadProgress) => void,
  options?: UploadOptions,
): Promise<InitiateUploadResponse> {
  if (!isReviewUploadable(file)) {
    throw new Error("Only image and video files can be uploaded.")
  }

  const { data: initiated } = await initiateReviewUpload(
    {
      workspaceId: target.workspaceId,
      ...(target.folderId ? { folderId: target.folderId } : {}),
      ...(target.assetId ? { assetId: target.assetId } : {}),
      ...(target.intent ? { intent: target.intent } : {}),
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    },
    options?.idempotencyKey ?? crypto.randomUUID(),
  )
  return sendPartsAndComplete(file, initiated, onProgress, options)
}

/** English text for what the task review page's "New version" upload can be refused with (the backend writes Vietnamese). */
const TASK_UPLOAD_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  1146: "Another upload changed this file at the same moment. Try again.",
  1147: "The upload session expired. Please upload the file again.",
  1148: "This file is too large to store.",
  1149: "That file isn't a video, image or PDF that can be reviewed.",
  1153: "Only the person assigned to this task can upload its versions.",
  // Video-review R6: the upload names the task's own file — gone from the task (binned, moved) since the page loaded.
  1327: "This file can't take a new version here. Reload the page and try again.",
  1328: "A new version has to be the same kind of file (video, image or PDF).",
}

/**
 * What the task review page shows for a failed upload: English for every API refusal (never the backend's own text),
 * and this module's own English messages (wrong file type, a failed part) as they are.
 */
export function describeTaskUploadError(err: unknown): string {
  if (err instanceof ApiError) {
    const known = err.code !== undefined ? TASK_UPLOAD_ERROR_MESSAGES[err.code] : undefined
    return known ?? apiErrorMessage(err, "Upload failed. Try again.")
  }
  return err instanceof Error && err.message ? err.message : "Upload failed. Try again."
}
