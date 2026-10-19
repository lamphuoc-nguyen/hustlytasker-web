/**
 * VQ-20 — the create-task forms keep what was typed in this browser for a short while, so closing the dialog by
 * mistake (X, Esc, a click outside, Cancel) loses nothing. Owner decision 2026-10-09: a draft lives 3 minutes after
 * its LAST save (HustlyTasker parity) — every edit saves, and so does closing the form — then it is ignored and removed
 * (on the next read, when a create form opens, and whenever the dashboard loads or the session ends).
 *
 * One draft per user × workspace × form × launch context, so a draft never shows up for someone else, in another
 * workspace, or in another project than the one it was typed for. Only plain values are stored — never File objects.
 *
 * Every storage access is wrapped: a private window, a full quota or a corrupt entry means "no draft", never a crash.
 */

/** Every create-task draft key starts with this — logout clears them by prefix. */
export const CREATE_TASK_DRAFT_PREFIX = "velox-create-task-draft:"

/** Owner decision 2026-10-09: 3 minutes after the last save (an edit, or closing the form). */
export const CREATE_TASK_DRAFT_TTL_MS = 3 * 60 * 1000

/** Envelope version — a different one (an older build's) reads as no draft. */
const DRAFT_VERSION = 1

/** Milliseconds since the epoch; injectable so tests can move time without touching the real clock. */
export type DraftClock = () => number

export const systemClock: DraftClock = () => Date.now()

/**
 * The forms that keep a draft: the 5-step wizard, "Several tasks", and the invoice editor (same rules: per user,
 * workspace and launch context, 3 minutes after the last save, cleared on sign-out). Each keeps its own draft.
 */
export type CreateTaskDraftForm = "wizard" | "several" | "invoice"

export interface CreateTaskDraftScope {
  userId: string | null | undefined
  workspaceId: string | null | undefined
  form: CreateTaskDraftForm
  /** Where the dialog was opened from — see {@link createTaskDraftContext}. */
  context: string
}

/** A stored draft that is still live, with the preset it was typed under. */
export interface CreateTaskDraft<T> {
  data: T
  savedAt: number
  preset: string
}

interface StoredDraft {
  v: number
  savedAt: number
  preset: string
  data: unknown
}

/** The launch context: "global", "project:12" or "project:12/folder:abc". */
export function createTaskDraftContext(scope?: { clientId: number; folderId?: string | null } | null): string {
  if (!scope) return "global"
  return scope.folderId ? `project:${scope.clientId}/folder:${scope.folderId}` : `project:${scope.clientId}`
}

function userPrefix(userId: string): string {
  return `${CREATE_TASK_DRAFT_PREFIX}${encodeURIComponent(userId)}:`
}

/** The storage key, or null while the user or the workspace isn't known yet (nothing is saved or restored then). */
export function createTaskDraftKey(scope: CreateTaskDraftScope): string | null {
  if (!scope.userId || !scope.workspaceId) return null
  return `${userPrefix(scope.userId)}${encodeURIComponent(scope.workspaceId)}:${scope.form}:${encodeURIComponent(scope.context)}`
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null
    return window.localStorage ?? null
  } catch {
    // Some browsers throw on the getter itself when site data is blocked.
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function parseEnvelope(raw: string | null): StoredDraft | null {
  if (raw === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  const { v, savedAt, preset, data } = parsed
  if (v !== DRAFT_VERSION || typeof savedAt !== "number" || !Number.isFinite(savedAt) || typeof preset !== "string") {
    return null
  }
  return { v, savedAt, preset, data }
}

/** Live = saved less than 3 minutes ago. A time in the future (the clock moved back) counts as expired. */
function isLive(savedAt: number, now: number): boolean {
  const age = now - savedAt
  return age >= 0 && age < CREATE_TASK_DRAFT_TTL_MS
}

export function removeCreateTaskDraft(key: string): void {
  try {
    storage()?.removeItem(key)
  } catch {
    // Storage unavailable — nothing was kept there either.
  }
}

/**
 * The live draft under `key`, or null. An expired, corrupt or unreadable entry is removed on the way. `parse` checks
 * the payload's shape; returning null there discards it too.
 */
export function readCreateTaskDraft<T>(
  key: string,
  parse: (data: unknown) => T | null,
  now: number,
): CreateTaskDraft<T> | null {
  const store = storage()
  if (!store) return null
  let raw: string | null
  try {
    raw = store.getItem(key)
  } catch {
    return null
  }
  if (raw === null) return null
  const envelope = parseEnvelope(raw)
  if (!envelope || !isLive(envelope.savedAt, now)) {
    removeCreateTaskDraft(key)
    return null
  }
  let data: T | null
  try {
    data = parse(envelope.data)
  } catch {
    data = null
  }
  if (data === null) {
    removeCreateTaskDraft(key)
    return null
  }
  return { data, savedAt: envelope.savedAt, preset: envelope.preset }
}

/** Saves `data` as the draft under `key`, stamped `now`. False when storage refused it (private mode, quota). */
export function writeCreateTaskDraft(key: string, data: unknown, preset: string, now: number): boolean {
  const store = storage()
  if (!store) return false
  try {
    const envelope: StoredDraft = { v: DRAFT_VERSION, savedAt: now, preset, data }
    store.setItem(key, JSON.stringify(envelope))
    return true
  } catch {
    return false
  }
}

function draftKeys(prefix: string): string[] {
  const store = storage()
  if (!store) return []
  const keys: string[] = []
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)
      if (key?.startsWith(prefix)) keys.push(key)
    }
  } catch {
    return keys
  }
  return keys
}

/**
 * Drops every create-task draft (any user) that is expired or unreadable — housekeeping when a form opens, when the
 * dashboard loads and when the session ends, so client prices, wages and links don't sit in a shared browser.
 */
export function pruneExpiredCreateTaskDrafts(now: number): void {
  const store = storage()
  if (!store) return
  for (const key of draftKeys(CREATE_TASK_DRAFT_PREFIX)) {
    let raw: string | null = null
    try {
      raw = store.getItem(key)
    } catch {
      continue
    }
    const envelope = parseEnvelope(raw)
    if (!envelope || !isLive(envelope.savedAt, now)) removeCreateTaskDraft(key)
  }
}

/**
 * Explicit sign-out: forgets the create-task drafts of `userId` — client names, prices and links have no business
 * outliving the session on a shared computer. Without a user id (it wasn't loaded) every create-task draft goes.
 */
export function clearCreateTaskDrafts(userId?: string | null): void {
  const prefix = userId ? userPrefix(userId) : CREATE_TASK_DRAFT_PREFIX
  for (const key of draftKeys(prefix)) removeCreateTaskDraft(key)
}
