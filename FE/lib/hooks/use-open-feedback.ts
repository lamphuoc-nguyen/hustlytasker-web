"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { getReviewAssetVersions, getReviewClientComments, getReviewComments, getTaskClientNotes } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewCommentResponse, ReviewMediaKind, TaskClientNoteResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import type { FeedbackSource } from "@/components/dashboard/review/feedback-cue-chips"

/**
 * Open feedback (AUDIT 6.2, PLAN-REVIEW #2/#23): every open note on every live version of a task's outputs, so the
 * notes left on V1 don't drop out of view when V2 lands. Built from the existing reads only — the versions of each
 * output (`getReviewAssetVersions`, live versions: trashed ones are not returned) and, per ready version, the team's
 * thread (`getReviewComments`, the staff-only notes) and the client's (`getReviewClientComments`, the /r/ notes and
 * the staff replies to them). No new endpoint.
 *
 * - Grouped by output (in the order the ids are given), then by version (newest first), then by moment
 *   (timecode, else page; notes on neither last), oldest first on a tie.
 * - Open root notes only: a reply is part of its thread, a resolved note is done.
 * - Loads only while `enabled` is true (the list is on screen), at most {@link OPEN_FEEDBACK_MAX_IN_FLIGHT} requests at
 *   a time, and never asks for the notes of a version that isn't READY (it can't have any: a note needs a ready cut).
 * - A version whose notes fail to load keeps its place with an error; every other version still shows.
 * - B2: given the task, the client's portal notes too (`getTaskClientNotes`, every Request changes note the portal
 *   stored, with its version and date). A server before V101 has no such read: any failure leaves them unknown (null),
 *   and the page keeps showing the task's own portal note as before.
 */

/** The most requests in flight at once, across every output and version of one load. */
export const OPEN_FEEDBACK_MAX_IN_FLIGHT = 3

export interface OpenFeedbackNote {
  comment: ReviewCommentResponse
  /** Client: written on the review link. Internal: the team's staff-only notes. Team: a staff note the client can see. */
  source: FeedbackSource
  assetId: string
  versionId: string
  versionNumber: number
  /** The note sits on the output's head version. */
  current: boolean
}

export interface OpenFeedbackVersion {
  versionId: string
  versionNumber: number
  /** The output's head version. */
  current: boolean
  /** Open root notes on this version, by moment. */
  notes: OpenFeedbackNote[]
  /** How many notes are open here; null when a list failed to load (the count would be short). */
  openCount: number | null
  /** Why this version's notes (or part of them) couldn't be loaded. */
  error: string | null
}

export interface OpenFeedbackOutput {
  assetId: string
  /** The output's name in the review library; null when its versions couldn't be loaded. */
  name: string | null
  mediaKind: ReviewMediaKind | null
  /** Ready live versions, newest first. */
  versions: OpenFeedbackVersion[]
  /** Live versions not listed because they aren't READY (uploading, processing or failed). */
  skippedVersions: number
  /** Why the output's versions couldn't be loaded. */
  error: string | null
}

/** The open notes on one live version — what a "V1: 5 open · V2: 2 open" line reads. */
export interface OpenFeedbackCount {
  assetId: string
  versionId: string
  versionNumber: number
  /** Null when the version's notes couldn't all be loaded. */
  open: number | null
}

export interface OpenFeedback {
  /** One entry per asset id, in the order given. Empty until the first load finishes. */
  outputs: OpenFeedbackOutput[]
  /**
   * B2 — the client's portal notes on the task, newest first, when the hook was given the task. Null until read, when
   * no task was given, or when the read failed (a server before V101 answers no such route): not known.
   */
  clientNotes: TaskClientNoteResponse[] | null
  /** Every open note, in list order (output, newest version, moment). */
  notes: OpenFeedbackNote[]
  /** Open notes per ready live version. */
  counts: OpenFeedbackCount[]
  /** Open notes on every live version that loaded. A floor when `complete` is false. */
  total: number
  /** Every output and every version loaded. */
  complete: boolean
  /** A load is running (the last result, if any, stays in `outputs` meanwhile). */
  loading: boolean
  /** A load for the current ids has finished at least once (always true without ids: there is nothing to load). */
  loaded: boolean
  /** Read everything again — after a note is resolved, a version uploaded, … */
  reload: () => void
}

/** Who a note is from, read from the note itself — the same rule the review thread's bubble uses. */
export function noteSource(comment: ReviewCommentResponse): FeedbackSource {
  // A guest name means the review link (the client); a decision note can be stored internal and still be theirs.
  if (comment.guestName) return "client"
  return comment.internal ? "internal" : "team"
}

/** A note is open feedback when it starts a thread and nobody resolved it. */
export function isOpenRootNote(comment: ReviewCommentResponse): boolean {
  return comment.parentId === null && comment.resolvedAt === null
}

/** By moment: timecode, else page, else last; oldest first on a tie. */
export function compareNoteMoment(a: ReviewCommentResponse, b: ReviewCommentResponse): number {
  const rank = (c: ReviewCommentResponse) => (c.timecodeMs !== null ? 0 : c.pageNumber != null ? 1 : 2)
  const at = (c: ReviewCommentResponse) => c.timecodeMs ?? c.pageNumber ?? 0
  return rank(a) - rank(b) || at(a) - at(b) || a.createdAt.localeCompare(b.createdAt)
}

class LoadAborted extends Error {
  constructor() {
    super("Open feedback load aborted")
    this.name = "LoadAborted"
  }
}

/**
 * Runs tasks with at most `max` in flight, first come first served. A task whose `signal` has aborted by its turn
 * never starts (it rejects); one already running finishes on its own and keeps its slot until then — a fetch can't be
 * called back, so a load that replaces an aborted one shares the same limiter and waits for those slots.
 */
export function createRequestLimiter(max: number) {
  let active = 0
  const queue: Array<() => void> = []
  const pump = () => {
    while (active < max && queue.length > 0) queue.shift()!()
  }
  return function limit<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        if (signal?.aborted) {
          reject(new LoadAborted())
          return
        }
        active++
        let running: Promise<T>
        try {
          running = task()
        } catch (err) {
          running = Promise.reject(err)
        }
        running.then(resolve, reject).finally(() => {
          active--
          pump()
        })
      })
      pump()
    })
  }
}

export type RequestLimiter = ReturnType<typeof createRequestLimiter>

/** One load's way to send a request: through the limiter, under that load's abort signal. */
type Run = <T>(task: () => Promise<T>) => Promise<T>

async function loadVersion(assetId: string, version: ReviewAssetVersionItem, run: Run): Promise<OpenFeedbackVersion> {
  const [team, client] = await Promise.allSettled([
    run(() => getReviewComments(version.id)),
    run(() => getReviewClientComments(version.id)),
  ])
  const seen = new Set<string>()
  const notes: OpenFeedbackNote[] = []
  for (const settled of [team, client]) {
    if (settled.status !== "fulfilled") continue
    for (const comment of settled.value.data) {
      if (!isOpenRootNote(comment) || seen.has(comment.id)) continue
      seen.add(comment.id)
      notes.push({
        comment,
        source: noteSource(comment),
        assetId,
        versionId: version.id,
        versionNumber: version.versionNumber,
        current: version.current,
      })
    }
  }
  notes.sort((a, b) => compareNoteMoment(a.comment, b.comment))
  const failed = [team, client].find((settled) => settled.status === "rejected")
  return {
    versionId: version.id,
    versionNumber: version.versionNumber,
    current: version.current,
    notes,
    openCount: failed ? null : notes.length,
    error: failed ? apiErrorMessage(failed.reason, `Couldn't load the notes on V${version.versionNumber}.`) : null,
  }
}

async function loadOutput(assetId: string, run: Run): Promise<OpenFeedbackOutput> {
  let listing
  try {
    listing = (await run(() => getReviewAssetVersions(assetId))).data
  } catch (err) {
    return {
      assetId,
      name: null,
      mediaKind: null,
      versions: [],
      skippedVersions: 0,
      error: apiErrorMessage(err, "Couldn't load this output's versions."),
    }
  }
  const live = listing.versions
  const ready = live.filter((v) => v.pipelineStatus === "READY").sort((a, b) => b.versionNumber - a.versionNumber)
  const versions = await Promise.all(ready.map((v) => loadVersion(assetId, v, run)))
  return {
    assetId,
    name: listing.asset?.name ?? null,
    mediaKind: listing.asset?.mediaKind ?? null,
    versions,
    skippedVersions: live.length - ready.length,
    error: null,
  }
}

/**
 * Reads the open feedback of the given outputs. Never rejects: a failed output or version comes back with its
 * `error` set, and the rest load as usual. Pass `limiter` to share the cap with earlier loads whose requests may still
 * be running (the hook does); otherwise this load gets its own, `maxInFlight` wide.
 */
export async function loadOpenFeedback(
  assetIds: readonly string[],
  {
    maxInFlight = OPEN_FEEDBACK_MAX_IN_FLIGHT,
    signal,
    limiter,
  }: { maxInFlight?: number; signal?: AbortSignal; limiter?: RequestLimiter } = {}
): Promise<OpenFeedbackOutput[]> {
  const limit = limiter ?? createRequestLimiter(maxInFlight)
  const run: Run = (task) => limit(task, signal)
  return Promise.all(assetIds.map((assetId) => loadOutput(assetId, run)))
}

/**
 * B2 — the client's portal notes on a task, newest first, or null when they can't be read (a server before V101 has no
 * such route; a network error). Never rejects.
 */
export async function loadClientNotes(
  taskId: string,
  { signal, limiter }: { signal?: AbortSignal; limiter?: RequestLimiter } = {}
): Promise<TaskClientNoteResponse[] | null> {
  const limit = limiter ?? createRequestLimiter(OPEN_FEEDBACK_MAX_IN_FLIGHT)
  try {
    const { data } = await limit(() => getTaskClientNotes(taskId), signal)
    return Array.isArray(data) ? data : null
  } catch {
    return null
  }
}

/** The notes in list order, and the per-version counts, of loaded outputs. */
export function summarizeOpenFeedback(outputs: readonly OpenFeedbackOutput[]) {
  const notes = outputs.flatMap((o) => o.versions.flatMap((v) => v.notes))
  const counts: OpenFeedbackCount[] = outputs.flatMap((o) =>
    o.versions.map((v) => ({ assetId: o.assetId, versionId: v.versionId, versionNumber: v.versionNumber, open: v.openCount }))
  )
  const complete = outputs.every((o) => o.error === null && o.versions.every((v) => v.error === null))
  return { notes, counts, total: notes.length, complete }
}

const NO_OUTPUTS: OpenFeedbackOutput[] = []

/** What one load is for: the outputs' ids and, for B2, the task whose portal notes come too. */
function loadKeyOf(idsKey: string, taskId: string | null | undefined): string {
  // Ids are UUIDs and a task id never holds a NUL, so the two parts can't run together.
  return `${taskId ?? ""}\u0000${idsKey}`
}

/**
 * The open feedback of a task's outputs, read only while `enabled` (pass whether the list is showing). The result is
 * kept when `enabled` turns off again, and read afresh when the ids change, `reload` is called or `refreshKey` changes.
 *
 * `refreshKey` (optional): anything that means the notes may have moved on — a new version, a status the server moves
 * with notes resolved (T3), a note resolved on the page. A change marks the result stale; it is read again the next time
 * the list is enabled (at once if it is showing), and the last result stays on screen meanwhile.
 *
 * `taskId` (optional, B2): the task whose portal notes are read with the outputs' notes, under the same rules.
 */
export function useOpenFeedback({
  assetIds,
  enabled,
  refreshKey = "",
  taskId = null,
}: {
  assetIds: readonly string[]
  enabled: boolean
  refreshKey?: string | number
  taskId?: string | null
}): OpenFeedback {
  // Asset ids are UUIDs, so a newline can't occur in one.
  const idsKey = assetIds.join("\n")
  const loadKey = loadKeyOf(idsKey, taskId)
  const nothingToLoad = idsKey === "" && !taskId
  // One limiter for every load of this list: a reload or an id change can't add 3 requests on top of the ones an
  // aborted load still has running.
  const [limiter] = useState(() => createRequestLimiter(OPEN_FEEDBACK_MAX_IN_FLIGHT))
  const [nonce, setNonce] = useState(0)
  const [result, setResult] = useState<{
    loadKey: string
    nonce: number
    refreshKey: string | number
    outputs: OpenFeedbackOutput[]
    clientNotes: TaskClientNoteResponse[] | null
  } | null>(null)

  const sameKey = result !== null && result.loadKey === loadKey
  const fresh = sameKey && result.nonce === nonce && result.refreshKey === refreshKey
  const wanted = enabled && !nothingToLoad && !fresh

  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    const ids = idsKey === "" ? [] : idsKey.split("\n")
    Promise.all([
      loadOpenFeedback(ids, { signal: controller.signal, limiter }),
      taskId ? loadClientNotes(taskId, { signal: controller.signal, limiter }) : Promise.resolve(null),
    ])
      .then(([outputs, clientNotes]) => {
        if (!controller.signal.aborted) setResult({ loadKey, nonce, refreshKey, outputs, clientNotes })
      })
      .catch(() => {
        // Both loads settle every request themselves; nothing reaches here.
      })
    return () => controller.abort()
  }, [wanted, loadKey, idsKey, taskId, nonce, refreshKey, limiter])

  const outputs = sameKey ? result.outputs : NO_OUTPUTS
  const clientNotes = sameKey ? result.clientNotes : null
  const summary = useMemo(() => summarizeOpenFeedback(outputs), [outputs])
  const reload = useCallback(() => setNonce((n) => n + 1), [])

  return {
    outputs,
    clientNotes,
    ...summary,
    loading: wanted,
    // No output and no task means nothing to load: the list can say there are no open notes instead of staying blank.
    loaded: sameKey || nothingToLoad,
    reload,
  }
}
