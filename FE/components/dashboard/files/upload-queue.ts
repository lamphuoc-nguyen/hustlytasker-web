/**
 * Video-review R6 (V14, spec §5.4) — the Storage upload queue as an explicit state machine, one item per file:
 *
 * ```
 * NEEDS_CHOICE ─(choose)─┐
 * QUEUED → UPLOADING(progress) → UPLOADED(server complete ok) → PROCESSING(pipeline) → READY
 *    ↘ CANCELLED     ↘ FAILED_UPLOAD (retryable)                   ↘ FAILED_PROCESSING (terminal: "Upload a new version")
 * ```
 *
 * - "Uploaded" (the bytes arrived) is never shown as "ready" (the preview can play) — they are separate steps.
 * - The Idempotency-Key is made once per queued file and kept by Retry, so a lost response replays the same server
 *   session instead of creating a second file or version.
 * - Each item moves on its own: one failure never removes or blocks another item.
 * - The intent is explicit: NEW_ASSET into a folder, or NEW_VERSION of one file — never guessed from the file name.
 *
 * Pure: a reducer and small helpers, unit tested in `upload-queue.test.ts`. FilesView runs the network side.
 */
import type { ReviewPipelineStatus, ReviewUploadIntent, UploadStatusResponse } from "@/lib/api"

export type UploadPhase =
  | "NEEDS_CHOICE"
  | "QUEUED"
  | "UPLOADING"
  | "UPLOADED"
  | "PROCESSING"
  | "READY"
  | "FAILED_UPLOAD"
  | "FAILED_PROCESSING"
  | "CANCELLED"

export interface UploadQueueItem {
  id: string
  /** What the card shows — the path relative to a dropped folder, e.g. "Shoot/Day 1/clip.mp4". */
  name: string
  totalBytes: number
  loadedBytes: number
  /** Children key (`"root"` or a folder id) of the view the upload was started from — where its card shows. */
  folderKey: string
  /** Where a new file goes (null = the workspace root). */
  targetFolderId: string | null
  intent: ReviewUploadIntent
  /** NEW_VERSION: the file this becomes the next version of. */
  targetAssetId: string | null
  targetAssetName: string | null
  /** NEEDS_CHOICE: the same-named file already in the target folder. */
  conflictAssetId: string | null
  conflictAssetName: string | null
  /** Made once when the file is queued; Retry reuses it (see the module comment). */
  idempotencyKey: string
  phase: UploadPhase
  /** Known once the server opened the session — what Retry and the processing poll ask about. */
  sessionId: string | null
  assetId: string | null
  versionNumber: number | null
  error: string | null
}

export type UploadQueueAction =
  | { type: "enqueue"; items: UploadQueueItem[] }
  | { type: "choose"; id: string; choice: ReviewUploadIntent }
  | { type: "start"; id: string }
  | { type: "session"; id: string; sessionId: string; assetId?: string; versionNumber?: number }
  | { type: "progress"; id: string; loadedBytes: number }
  | { type: "uploaded"; id: string }
  /** Retry found that the server already has the file (only its answer was lost): on to processing, nothing re-sent. */
  | { type: "received"; id: string }
  | { type: "processing"; id: string }
  | { type: "ready"; id: string }
  | { type: "failUpload"; id: string; error: string }
  | { type: "failProcessing"; id: string; error: string }
  /** `idempotencyKey`: only when the old server session can't be resumed (it was aborted) — a genuinely new upload. */
  | { type: "retry"; id: string; idempotencyKey?: string }
  | { type: "cancel"; id: string }
  | { type: "dismiss"; id: string }

/** Which phases each action may leave from. Anything else is ignored (the same array comes back). */
const FROM: Record<Exclude<UploadQueueAction["type"], "enqueue" | "dismiss">, UploadPhase[]> = {
  choose: ["NEEDS_CHOICE"],
  start: ["QUEUED"],
  session: ["UPLOADING"],
  progress: ["UPLOADING"],
  uploaded: ["UPLOADING"],
  received: ["FAILED_UPLOAD"],
  processing: ["UPLOADED"],
  ready: ["UPLOADED", "PROCESSING"],
  failUpload: ["QUEUED", "UPLOADING"],
  failProcessing: ["UPLOADED", "PROCESSING"],
  retry: ["FAILED_UPLOAD"],
  cancel: ["NEEDS_CHOICE", "QUEUED", "UPLOADING", "FAILED_UPLOAD"],
}

/** Done with, one way or the other — the card can be dismissed. */
export const TERMINAL_PHASES: ReadonlySet<UploadPhase> = new Set(["READY", "FAILED_PROCESSING", "CANCELLED"])

function apply(item: UploadQueueItem, action: Exclude<UploadQueueAction, { type: "enqueue" | "dismiss" }>): UploadQueueItem {
  switch (action.type) {
    case "choose":
      return action.choice === "NEW_VERSION"
        ? {
            ...item,
            phase: "QUEUED",
            intent: "NEW_VERSION",
            targetAssetId: item.conflictAssetId,
            targetAssetName: item.conflictAssetName,
          }
        : { ...item, phase: "QUEUED", intent: "NEW_ASSET", targetAssetId: null, targetAssetName: null }
    case "start":
      return { ...item, phase: "UPLOADING", loadedBytes: 0, error: null }
    case "session":
      return {
        ...item,
        sessionId: action.sessionId,
        assetId: action.assetId ?? item.assetId,
        versionNumber: action.versionNumber ?? item.versionNumber,
      }
    case "progress":
      return { ...item, loadedBytes: Math.min(Math.max(action.loadedBytes, 0), item.totalBytes) }
    case "uploaded":
    case "received":
      return { ...item, phase: "UPLOADED", loadedBytes: item.totalBytes, error: null }
    case "processing":
      return { ...item, phase: "PROCESSING" }
    case "ready":
      return { ...item, phase: "READY", error: null }
    case "failUpload":
      return { ...item, phase: "FAILED_UPLOAD", error: action.error }
    case "failProcessing":
      return { ...item, phase: "FAILED_PROCESSING", error: action.error }
    case "retry":
      return {
        ...item,
        phase: "QUEUED",
        error: null,
        loadedBytes: 0,
        ...(action.idempotencyKey ? { idempotencyKey: action.idempotencyKey, sessionId: null } : {}),
      }
    case "cancel":
      return { ...item, phase: "CANCELLED" }
  }
}

export function uploadQueueReducer(state: UploadQueueItem[], action: UploadQueueAction): UploadQueueItem[] {
  if (action.type === "enqueue") return action.items.length ? [...state, ...action.items] : state
  if (action.type === "dismiss") {
    const next = state.filter((item) => item.id !== action.id)
    return next.length === state.length ? state : next
  }
  const index = state.findIndex((item) => item.id === action.id)
  if (index === -1 || !FROM[action.type].includes(state[index].phase)) return state
  const next = [...state]
  next[index] = apply(state[index], action)
  return next
}

/** A queued file. `conflict` = a same-named file already sits in the target folder: the item waits for a choice. */
export function newUploadItem(input: {
  id: string
  idempotencyKey: string
  name: string
  totalBytes: number
  folderKey: string
  targetFolderId: string | null
  intent: ReviewUploadIntent
  targetAsset?: { id: string; name: string } | null
  conflict?: { id: string; name: string } | null
}): UploadQueueItem {
  return {
    id: input.id,
    name: input.name,
    totalBytes: input.totalBytes,
    loadedBytes: 0,
    folderKey: input.folderKey,
    targetFolderId: input.targetFolderId,
    intent: input.intent,
    targetAssetId: input.intent === "NEW_VERSION" ? (input.targetAsset?.id ?? null) : null,
    targetAssetName: input.intent === "NEW_VERSION" ? (input.targetAsset?.name ?? null) : null,
    conflictAssetId: input.conflict?.id ?? null,
    conflictAssetName: input.conflict?.name ?? null,
    idempotencyKey: input.idempotencyKey,
    phase: input.conflict && input.intent === "NEW_ASSET" ? "NEEDS_CHOICE" : "QUEUED",
    sessionId: null,
    assetId: null,
    versionNumber: null,
    error: null,
  }
}

/**
 * The queued items to start now, at most `maxRunning` uploading at once. Two files with the same name for the same
 * folder never upload side by side: the second waits, so its " (n)" name is decided after the first one exists.
 */
export function nextToStart(items: UploadQueueItem[], maxRunning: number): UploadQueueItem[] {
  const running = items.filter((item) => item.phase === "UPLOADING")
  const busy = new Set(running.map(sameTargetKey))
  const picked: UploadQueueItem[] = []
  for (const item of items) {
    if (running.length + picked.length >= maxRunning) break
    if (item.phase !== "QUEUED") continue
    const key = sameTargetKey(item)
    if (busy.has(key)) continue
    busy.add(key)
    picked.push(item)
  }
  return picked
}

function sameTargetKey(item: UploadQueueItem) {
  const fileName = item.name.split("/").pop() ?? item.name
  return `${item.targetAssetId ?? item.targetFolderId ?? "root"}|${fileName.toLowerCase()}`
}

/** The queue phase a server pipeline status means for an item past upload — null while the server still waits for bytes. */
export function phaseFromPipeline(status: ReviewPipelineStatus): "PROCESSING" | "READY" | "FAILED_PROCESSING" | null {
  switch (status) {
    case "UPLOADED":
    case "PROCESSING":
      return "PROCESSING"
    case "READY":
      return "READY"
    case "FAILED":
      return "FAILED_PROCESSING"
    default:
      return null
  }
}

/**
 * Retry of a failed upload, decided from what the server says about the item's session:
 * - `ALREADY_RECEIVED` — the server got the file (the answer was lost on the way back): no new upload, go on to processing;
 * - `RESUME` — the session is still open: same Idempotency-Key, the server re-signs it and the file is sent again;
 * - `RESTART` — no session, or it was closed/aborted: a new key, a genuinely new upload.
 */
export function retryPlan(status: UploadStatusResponse | null): "ALREADY_RECEIVED" | "RESUME" | "RESTART" {
  if (!status) return "RESUME"
  if (status.abortedAt || status.pipelineStatus === "FAILED") return "RESTART"
  if (status.completedAt || phaseFromPipeline(status.pipelineStatus) !== null) return "ALREADY_RECEIVED"
  return "RESUME"
}

/** The card's one-line status. */
export function uploadStatusText(item: UploadQueueItem): string {
  const percent = item.totalBytes > 0 ? Math.round((item.loadedBytes / item.totalBytes) * 100) : 0
  switch (item.phase) {
    case "NEEDS_CHOICE":
      return `“${item.conflictAssetName ?? item.name}” already exists here`
    case "QUEUED":
      return item.intent === "NEW_VERSION" ? `Waiting — new version of “${item.targetAssetName ?? "file"}”` : "Waiting to upload"
    case "UPLOADING":
      return `Uploading… ${percent}%`
    case "UPLOADED":
      return "Uploaded — starting processing"
    case "PROCESSING":
      return "Processing — preview not ready yet"
    case "READY":
      return item.versionNumber && item.versionNumber > 1 ? `Ready — version ${item.versionNumber}` : "Ready"
    case "FAILED_UPLOAD":
      return "Upload failed"
    case "FAILED_PROCESSING":
      return "Couldn't process this file — upload a new version"
    case "CANCELLED":
      return "Cancelled"
  }
}

/**
 * The runner's bookkeeping for one Storage page, kept outside React state on purpose: the queue as the runner last
 * wrote it (React state follows it for rendering), each queued file's bytes, and the abort handle of each upload in
 * flight. `apply` runs the reducer and returns the new queue, or null when the action changed nothing.
 */
export function createUploadRuntime() {
  let items: UploadQueueItem[] = []
  const jobs = new Map<string, { file: File; workspaceId: string }>()
  const aborts = new Map<string, AbortController>()
  return {
    items: () => items,
    apply(action: UploadQueueAction): UploadQueueItem[] | null {
      const next = uploadQueueReducer(items, action)
      if (next === items) return null
      items = next
      return next
    },
    job: (id: string) => jobs.get(id),
    setJob: (id: string, job: { file: File; workspaceId: string }) => void jobs.set(id, job),
    dropJob: (id: string) => void jobs.delete(id),
    abortFor: (id: string) => aborts.get(id),
    setAbort: (id: string, controller: AbortController) => void aborts.set(id, controller),
    dropAbort: (id: string) => void aborts.delete(id),
  }
}
