import { emptyDraft, hasContent, type NoteDraft } from "@/lib/review-session"

/**
 * Notes being written on a review screen, kept in this browser so a reload, a closed tab or a dropped connection loses
 * nothing. One entry per scope: `staff:<userId>:<taskId>`, or `guest:<slug>` on a review link. A day after the last edit
 * they are ignored and removed; a review is interrupted for longer than the create-task form's three minutes.
 *
 * Only plain values are stored: a File can't be, so a restored draft counts its images and the composer asks for them
 * again. Every storage access is wrapped: a private window, a full quota or a corrupt entry means "no draft", never a crash.
 */

export const REVIEW_NOTE_DRAFT_PREFIX = "velox-review-note-draft:"
export const REVIEW_NOTE_DRAFT_TTL_MS = 24 * 60 * 60 * 1000

/** Envelope version: a different one (an older build's) reads as no draft. */
const VERSION = 1

interface Stored {
  v: number
  savedAt: number
  drafts: Record<string, unknown>
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null)
  } catch {
    return null
  }
}

const keyOf = (scope: string) => `${REVIEW_NOTE_DRAFT_PREFIX}${scope}`

function parseDraft(value: unknown): NoteDraft | null {
  if (typeof value !== "object" || value === null) return null
  const draft = value as Partial<NoteDraft>
  if (typeof draft.versionId !== "string" || typeof draft.body !== "string") return null
  return {
    ...emptyDraft(draft.versionId, typeof draft.parentId === "string" ? draft.parentId : null),
    body: draft.body,
    anchorMs: typeof draft.anchorMs === "number" ? draft.anchorMs : null,
    general: draft.general === true,
    section: draft.section ?? null,
    drawing: draft.drawing ? { ...draft.drawing, editing: false } : null,
    lostFiles: typeof draft.lostFiles === "number" ? draft.lostFiles : 0,
  }
}

/** The drafts stored for `scope` that are still live; an expired or unreadable entry is removed on the way. */
export function readNoteDrafts(scope: string, now = Date.now()): Record<string, NoteDraft> {
  const store = storage()
  if (!store) return {}
  try {
    const raw = store.getItem(keyOf(scope))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<Stored>
    const age = now - (parsed.savedAt ?? Number.NaN)
    if (parsed.v !== VERSION || !(age >= 0 && age < REVIEW_NOTE_DRAFT_TTL_MS) || typeof parsed.drafts !== "object") {
      store.removeItem(keyOf(scope))
      return {}
    }
    const drafts: Record<string, NoteDraft> = {}
    for (const [key, value] of Object.entries(parsed.drafts ?? {})) {
      const draft = parseDraft(value)
      if (draft) drafts[key] = draft
    }
    return drafts
  } catch {
    try {
      store.removeItem(keyOf(scope))
    } catch {
      // Storage unavailable: nothing was kept there either.
    }
    return {}
  }
}

/** Saves what's worth keeping for `scope`; nothing left to keep clears the entry. */
export function writeNoteDrafts(scope: string, drafts: Record<string, NoteDraft>, now = Date.now()): void {
  const store = storage()
  if (!store) return
  const kept = Object.entries(drafts).filter(([, draft]) => hasContent(draft))
  try {
    if (kept.length === 0) {
      store.removeItem(keyOf(scope))
      return
    }
    const entries = kept.map(([key, { files, ...draft }]) => [key, { ...draft, lostFiles: draft.lostFiles + files.length }])
    store.setItem(keyOf(scope), JSON.stringify({ v: VERSION, savedAt: now, drafts: Object.fromEntries(entries) }))
  } catch {
    // A full quota or blocked storage: the note just lives in this tab.
  }
}

/** Sign-out: the unsent notes of `userId`, or of every staff user when it isn't known. Review-link drafts stay. */
export function clearStaffNoteDrafts(userId?: string | null): void {
  const store = storage()
  if (!store) return
  const prefix = `${REVIEW_NOTE_DRAFT_PREFIX}staff:${userId ? `${userId}:` : ""}`
  try {
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i)
      if (key?.startsWith(prefix)) store.removeItem(key)
    }
  } catch {
    // Storage unavailable: nothing was kept there either.
  }
}

/** "Not you?" on a review link: the next person there mustn't find this one's notes. */
export function clearGuestNoteDrafts(slug: string): void {
  try {
    storage()?.removeItem(keyOf(`guest:${slug}`))
  } catch {
    // Storage unavailable: nothing was kept there either.
  }
}
