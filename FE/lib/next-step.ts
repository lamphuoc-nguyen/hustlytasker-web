import type { TaskKind } from "@/lib/api"
import { TASK_STATUS_LABELS, isKnownTaskStatus } from "@/lib/constants/task"
import type { GuidedActions } from "@/components/dashboard/task-view/task-flow-rules"
import {
  CLOSED_STATUSES,
  DECISION_STATUSES,
  NOT_STARTED_STATUSES,
  TURN_STATUS,
  clientMarkOf,
  type TurnInput,
  type TurnNames,
} from "@/lib/task-turn"

/**
 * The next-step strip's words and the task view's single lime button (PLAN WP0.2, PLAN-REVIEW #4, #5, #6, #18, owner
 * decisions D9 + D11). Pure: the review views pass what they already know — the review switches, the version, the
 * server's `callerCanSendToClient` — and get back one short state line plus an optional explanation for a (?)
 * (help-tips GUIDELINE §3). Nothing here decides a permission; every "may" is an input.
 *
 * Copy truth (PLAN §2.4). Every line holds for every switch combination, or branches on the switch it depends on:
 * - C1 `moveToReviewWhenReady` — what a finished cut does in production (TaskSyncServiceImpl.applyReadyTable: V1 to
 *   Submitted for review, E1 to Overdue; with C1 off the status stays). Unknown → no claim.
 * - T3 `autoSubmitRevisedVersions` — a fix round's cut does what Confirm fix done does, for the task's editor
 *   (TaskSyncServiceImpl.autoSubmitRevisedVersion + t3SkipReason; at Client requested changes through V7). Unknown → no claim.
 * - V7 is always on: at Sent to client or Client requested changes with a client mark, a new cut takes the client link
 *   back and pulls the task to Submitted for review (revokeClientLinkOnNewCut) — unless T3 moves the fix on instead.
 * - C2 `moveOnClientChanges` changes no line: it decides whether the client's request moves Sent to client to Client
 *   requested changes (ClientDecisionServiceImpl), and the status plus the client mark already carry that.
 * - Extended editor permissions and "supervisor review every round" reach the strip only through the server's
 *   `callerCanSendToClient` (ReviewSendPolicy).
 * Nothing here says who was told, except E1's "tells your manager" (TaskSyncServiceImpl.readyNotices). Feedback never
 * arrives from email or chat apps, and no line suggests it does.
 */

const S = TURN_STATUS

/** The strip's content: one short state line (≤ ~80 characters) and the (?) explanation, if any. */
export interface NextStep {
  line: string
  help?: string[]
}

export interface NextStepViewer {
  userId: string | null | undefined
  /**
   * A board manager: `canManageWorkspace(role)` — the board OWNER/ADMIN check the review page already uses for its
   * decisions (`isWorkspaceAdmin`). Unknown = false: show nothing extra.
   */
  isBoardManager?: boolean | null
}

export type GuidedAction = "start" | "submit" | null

export interface NextStepInput extends TurnInput {
  /** MEDIA and PARENT are uploaded cuts; DOCUMENT is written in the app and frozen into versions on submit. */
  kind?: TaskKind | null
  viewer: NextStepViewer
  /** Display names from the board's members; a missing name reads "the editor" / "a manager". */
  names?: TurnNames
  /** The task has a version: a review asset (video) or a frozen version (document). */
  hasVersion: boolean
  /** The number of the cut a decision applies to — the head the server would send (`headVersionNumber ?? versionNumber`). */
  versionNumber?: number | null
  /** The version on screen finished processing (`pipelineStatus === "READY"`). Documents are always ready. */
  ready?: boolean
  /** Sent to client with its client link expired or revoked (Copy client link answered 1564). */
  clientLinkGone?: boolean
  /** An older cut is on screen, so Approve & send would send one the reviewer isn't looking at (`approveSendTarget`). */
  sendingOlderCut?: boolean
  /** The guided button this person has: `guidedReviewAction(...)`, or {@link guidedActionOf} of `guidedActionsFor(...)`. */
  guidedAction?: GuidedAction
  /**
   * CO-13 — a finished version newer than the newest one holding open notes is up: the fix is uploaded (the fact the
   * Confirm fix done dialog warns on; {@link fixUploadedFrom}). Read at Fixing internal feedback and Client requested
   * changes with T3 known off, where the cut doesn't move the task (at Client requested changes only with no client
   * mark: with one, V7 would have moved the task). Undefined or null = not known: no claim.
   */
  fixUploaded?: boolean | null
}

/** `guidedActionsFor`'s pair as the single guided action the strip talks about. */
export function guidedActionOf(actions: GuidedActions | null | undefined): GuidedAction {
  if (actions?.start) return "start"
  if (actions?.submit) return "submit"
  return null
}

/* ---- the strings (existing ones moved verbatim from video-review-view.tsx and document-review-view.tsx) ---- */

// video-review-view emptyDecisionNote(), split into a state line and its (?) where it explained.
const UPLOAD_FIRST = "Upload a version — there's nothing to decide on yet."
const PROCESSING = "This version is still processing."
const DECISION_OPENS = "The decision opens once it's ready to watch."
const START_FIRST = "Press Start first — then submit this cut for review."
const SUBMIT_WHEN_READY = "Submit for review when this cut is ready for a reviewer."
const WITH_CLIENT = "It's with the client now."
const WITH_CLIENT_HELP = "It comes back when they approve or ask for changes — or when a new version is uploaded."
const COMPLETE = "This task is complete."
// "an admin" → "a manager" (PLAN §2.7 relationship words); "status menu" → "stage menu", the task view's name for the
// same control (TaskStageSelect, where a board manager reopens it — checkManualMove R1), as in the D11 and Overdue lines.
const COMPLETE_HELP = "New comments and versions don't reopen it — a manager can, from the stage menu."
// "the workspace's admins" → "the folder's managers" (owner Q1: the month level is "Folder").
const DECISIONS_BELONG = "Decisions on this cut belong to the task's editor and the folder's managers."
// sendIsWithAnAdmin, "the workspace … with an admin" → "this folder … with a manager".
const SEND_NOT_YOURS = "Approve & send isn't yours here — this folder keeps sending to the client with a manager."
// The decision group's title.
const LINK_GONE = "The client link expired or was revoked."
const LINK_GONE_HELP = "Approve & send gives the client a new one."
const RESOLVING_NOT_APPROVING = "Resolving comments doesn't approve the cut."
const SWITCH_TO_LATEST = "Switch to it to approve & send."
// document-review-view's decision title and its empty-version hint.
const DOC_PORTAL = "Documents aren't shown on the client portal — approving completes the task for the team."
const DOC_RESOLVING = "Resolving comments doesn't approve the document."
const DOC_FREEZES = "Submitting for review freezes the draft as the next version."
const DOC_SUBMIT_YOURS = "Your turn: press Submit for review when the draft is ready."
const DOC_SUBMIT = "Press Submit for review when the draft is ready."

// New lines (PLAN WP0.2 examples, re-checked against §2.4 tables A–C).
/** D11 — a manager on Submitted for review with no version. The stage menu's In Revisions writes Revision. */
export const NO_VERSION_SEND_BACK = "No version uploaded. To send it back, move it to In Revisions in the stage menu."
const NO_VERSION = "No version yet — there's nothing to decide on."
const NO_EDITOR = "No editor yet."
const NO_EDITOR_ON_TASK = "No editor on this task."
const ASSIGN_ONE = "No editor yet. Assign one to get it started."
const CLIENT_ASKED = "The client asked for changes."
const FIX_UPLOAD = "Your turn: upload a new version with the fixes."
// Table A, E1 (C1 on): Assigned + a finished cut → Overdue, the managers are told. The move happens when the cut is
// READY, not at upload: Start pressed while it still processes means the task is In progress by then (V1, not E1).
const E1_HELP = "A cut that finishes processing before you press Start moves the task to Overdue and tells your manager."
// Table A, V1 (C1 on): In progress / Revision + a finished cut → Submitted for review.
const V1_HELP = "When it's ready, the task moves to Submitted for review by itself."
// C1 off: the status stays, Submit for review is the next press.
const SUBMIT_AFTER_HELP = "When it's ready, press Submit for review."
// T3 on, the uploader is the task's editor: A3 → A4 / A6 → A7, the output's open notes resolved.
const T3_HELP = "When it's ready, the open notes are marked resolved and the task moves on by itself."
// V7 (always on) with a client mark and T3 not acting: A5 / A6 → Submitted for review.
const V7_HELP = "When it's ready, the task moves back to Submitted for review by itself."
// T3 off at Fixing internal feedback: the cut doesn't move the task (Table A); Confirm fix done is the assignee's or a
// board manager's (video-review-view canConfirmFix).
const CONFIRM_AFTER_HELP = "When it's ready, press Confirm fix done."
// TaskTransitionGuard 1541 (editors can't leave Overdue) + Table A (a finished cut never moves Overdue).
const OVERDUE_HELP = "A new version doesn't move it out of Overdue — a manager does."
// CO-13: T3 off and the fix is up. Confirm fix done resolves the output's open notes and moves the task (API
// TaskTransitionGuard.FIX_TARGET: Fixing internal feedback → Internal feedback fixed, Client requested changes → Client
// feedback fixed; Table C), whatever the switches.
const CONFIRM_FIX_NOW = "Your turn: press Confirm fix done."
function confirmFixHelp(target: string): string {
  return `It marks the open notes resolved and moves the task to ${target}.`
}

/* ---- helpers ---- */

const isDocument = (kind: string | null | undefined) => kind === "DOCUMENT"

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function step(line: string, ...help: (string | null | undefined | false)[]): NextStep {
  const kept = help.filter((h): h is string => typeof h === "string" && h.length > 0)
  return kept.length > 0 ? { line, help: kept } : { line }
}

/** "V3", or a neutral word when the number isn't known. */
function versionLabel(n: number | null | undefined, doc: boolean): string {
  if (typeof n === "number") return `V${n}`
  return doc ? "the document" : "the cut"
}

/** True / false / null (unknown) for a switch. */
function flag(value: boolean | null | undefined): boolean | null {
  return typeof value === "boolean" ? value : null
}

/**
 * A board manager's step. "Your turn: …" only for the task's Manager, or for any board manager when the task has no
 * Manager: the status chip names the Manager (whoseTurn → turnLabel "with <Manager>"), so another board manager reads
 * the same step as a plain instruction instead of a turn claim the chip next to it contradicts.
 */
function managerStep(input: NextStepInput, text: string): string {
  const managerId = input.managerId || null
  const theirs = !managerId || (!!input.viewer.userId && input.viewer.userId === managerId)
  return theirs ? `Your turn: ${text}` : capitalize(text)
}

/** The status's English label, or the raw string for one this UI doesn't know. */
function statusText(status: string | null | undefined): string {
  if (!status) return "unknown"
  return isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status
}

/**
 * What the viewer should know or do next on this task. Lines start from the review page's own notes (moved verbatim),
 * name people by relationship (you, their name, the client, a manager), and keep the explanation for the (?).
 */
export function nextStep(input: NextStepInput): NextStep {
  const status = input.status ?? null
  const doc = isDocument(input.kind)
  const assigneeId = input.assigneeId || null
  const isAssignee = !!assigneeId && !!input.viewer.userId && input.viewer.userId === assigneeId
  const isManager = input.viewer.isBoardManager === true
  const maySend = input.callerCanSendToClient === true
  const ready = doc ? true : input.ready === true
  const c1 = flag(input.settings?.moveToReviewWhenReady)
  const t3 = flag(input.settings?.autoSubmitRevisedVersions)
  const mark = clientMarkOf(input)
  const v = versionLabel(input.versionNumber, doc)

  const assigneeName = input.names?.assignee?.trim() || "the editor"
  const managerName = (input.managerId && input.names?.manager?.trim()) || "a manager"
  const managerPossessive = `${managerName}'s`

  if (!status) return step(`Nothing to decide while the task is "${statusText(status)}".`)
  if (status === S.COMPLETED) return step(COMPLETE, COMPLETE_HELP)
  if (CLOSED_STATUSES.has(status)) return step("This task is cancelled.")
  if (input.isArchived === true) return step("This task is archived.")

  /* ---- production ---- */

  if (status === S.WAITING) return step(isManager ? ASSIGN_ONE : NO_EDITOR)

  if (NOT_STARTED_STATUSES.has(status)) {
    if (!assigneeId) return step(NO_EDITOR)
    if (isAssignee) {
      if (doc) return step("Your turn: press Start, then write the document.")
      return step(input.hasVersion ? START_FIRST : "Your turn: press Start, then upload your cut.", c1 === true && E1_HELP)
    }
    return step(`Waiting for ${assigneeName} to press Start.`)
  }

  if (status === S.OVERDUE) {
    if (isManager) return step(managerStep(input, "decide what happens next, from the stage menu."))
    if (isAssignee) return step(`${capitalize(managerName)} decides what happens next.`, OVERDUE_HELP)
    return step(`${capitalize(managerName)} decides what happens next.`)
  }

  if (status === S.IN_PROGRESS || status === S.REVISION) {
    if (!assigneeId) return step(NO_EDITOR_ON_TASK)
    const clientChanges = status === S.REVISION && mark === "changes"
    // The header's Submit also takes a link with no cut (guidedActionsFor doesn't look at versions): "this cut" needs one.
    if (input.guidedAction === "submit" && !clientChanges && (doc || (input.hasVersion && ready))) {
      if (!doc) return step(SUBMIT_WHEN_READY)
      // The draft is the assignee's to write: "Your turn" only for them (the chip says "with <assignee>").
      return step(isAssignee ? DOC_SUBMIT_YOURS : DOC_SUBMIT, DOC_FREEZES)
    }
    if (isAssignee && !doc) return productionUpload(status === S.REVISION, clientChanges, input.hasVersion, ready, c1)
    if (isAssignee) return step(DOC_SUBMIT_YOURS, DOC_FREEZES)
    if (clientChanges) return step(`${CLIENT_ASKED} It's with ${assigneeName}.`)
    return step(
      status === S.REVISION
        ? `${capitalize(assigneeName)} is working on the changes.`
        : `${capitalize(assigneeName)} is working on it.`
    )
  }

  /* ---- internal review ---- */

  if (DECISION_STATUSES.has(status)) {
    if (isManager) return managerDecision(input, status, doc, isAssignee, ready, maySend, v)
    if (isAssignee && !doc && maySend && input.hasVersion && ready) {
      if (input.sendingOlderCut) return olderCut(input.versionNumber)
      return step(`You may approve & send ${v}, or wait for ${managerPossessive} review.`, RESOLVING_NOT_APPROVING)
    }
    const line = `With ${managerName} for review.`
    if (isAssignee && !doc && input.callerCanSendToClient === false) return step(line, SEND_NOT_YOURS)
    if (!isAssignee && !doc) return step(line, DECISIONS_BELONG)
    return step(line)
  }

  if (status === S.A3) {
    if (!assigneeId) return step(NO_EDITOR_ON_TASK)
    if (isAssignee && doc) return step("Your turn: edit the draft, then press Changes made — review again.")
    if (isAssignee) {
      // The reviewed cut was ready, so a cut still processing here is the fix: don't ask for another upload.
      const processing = input.hasVersion && !ready
      if (t3 === true) return step(processing ? PROCESSING : FIX_UPLOAD, T3_HELP)
      if (t3 === false) {
        if (processing) return step(PROCESSING, CONFIRM_AFTER_HELP)
        // CO-13: the fix is up and the cut doesn't move the task (T3 off) — Confirm fix done is the next press.
        if (input.fixUploaded === true) return step(CONFIRM_FIX_NOW, confirmFixHelp(TASK_STATUS_LABELS[S.A4]))
        return step("Your turn: upload a new version, then press Confirm fix done.")
      }
      return step(processing ? PROCESSING : FIX_UPLOAD)
    }
    return step(`With ${assigneeName} for fixes.`)
  }

  /* ---- client review ---- */

  if (status === S.A5) {
    if (mark === "approved") {
      // Mark complete is a board manager's (video-review-view canConfirmComplete); the client approved the cut they hold.
      if (isManager) {
        return step(typeof input.versionNumber === "number" ? `Client approved ${v}. Mark complete.` : "Client approved. Mark complete.")
      }
      return step("Approved by the client · a manager marks it complete.")
    }
    if (mark === "changes") {
      // C2 off: the request is marked and the status stays. V7 (always on) pulls the task back once the new cut is ready.
      if (!assigneeId) return step(`${CLIENT_ASKED} ${NO_EDITOR_ON_TASK}`)
      if (isAssignee) {
        // A cut still processing is the fix (the client decided on a ready one): V7 runs when it's ready.
        const processing = input.hasVersion && !ready
        return step(`${CLIENT_ASKED} ${processing ? PROCESSING : "Your turn: upload a new version."}`, V7_HELP)
      }
      return step(`${CLIENT_ASKED} It's with ${assigneeName}.`)
    }
    if (input.clientLinkGone && maySend) return step(LINK_GONE, LINK_GONE_HELP)
    // AWAITING: V7 takes a new cut back to Submitted for review, live link or not (the mark alone is enough).
    if (mark === "awaiting") return step(WITH_CLIENT, WITH_CLIENT_HELP)
    // No mark: every send writes AWAITING (TaskRepository.casSendToClient), so this is an old row. A new cut then moves
    // the task only through a live link (V7) or C1 (V1 — A5 is in V1_FROM): the help's "or when a new version is
    // uploaded" holds for every link state only with C1 on. The client may still decide on the portal (A5 is a client
    // round status — PortalDerive.wasSentToClient).
    if (mark === "none") return step(WITH_CLIENT, c1 === true && WITH_CLIENT_HELP)
    return step("Sent to the client.")
  }

  if (status === S.A6) {
    if (!assigneeId) return step(`${CLIENT_ASKED} ${NO_EDITOR_ON_TASK}`)
    if (isAssignee) {
      // As at Fixing internal feedback: a cut still processing is the fix, so the line says so instead of "upload".
      const processing = input.hasVersion && !ready
      const line = processing ? PROCESSING : FIX_UPLOAD
      if (t3 === true) return step(line, T3_HELP)
      // CO-13: T3 off and a finished fix is up while the task is still here — V7 didn't take it back (no client mark and
      // no live link when it finished), so Confirm fix done is the next press. Only with no client mark: while the
      // client holds one, any cut that finished since would already have moved the task (V7 clears the mark as it
      // runs), so a "newer" head here is the cut the client saw, and older notes left open don't make it the fix.
      if (t3 === false && !processing && mark === "none" && input.fixUploaded === true) {
        return step(CONFIRM_FIX_NOW, confirmFixHelp(TASK_STATUS_LABELS[S.A7]))
      }
      // T3 off and the client holds a mark: V7 takes the link back and pulls the task to Submitted for review. With no
      // mark it depends on a live link this page can't see — no claim.
      if (t3 === false && (mark === "awaiting" || mark === "changes" || mark === "approved")) return step(line, V7_HELP)
      return step(line)
    }
    return step(`${CLIENT_ASKED} It's with ${assigneeName}.`)
  }

  return step(`Nothing to decide while the task is "${statusText(status)}".`)
}

/** The editor's line while the task is in production or Revision (Table A rows V1 and "Revision with CHANGES"). */
function productionUpload(
  revision: boolean,
  clientChanges: boolean,
  hasVersion: boolean,
  ready: boolean,
  c1: boolean | null
): NextStep {
  const afterReady = c1 === true ? V1_HELP : c1 === false ? SUBMIT_AFTER_HELP : null
  const processing = hasVersion && !ready
  // With the client's request open, the cut they decided on was ready: one still processing is the fix.
  if (clientChanges) return step(`${CLIENT_ASKED} ${processing ? PROCESSING : "Your turn: upload a new version."}`, afterReady)
  if (processing) return step(PROCESSING, afterReady)
  const what = revision ? "a new version" : "your cut"
  if (c1 === true) return step(`Your turn: upload ${what}.`, V1_HELP)
  if (c1 === false) return step(`Your turn: upload ${what}, then press Submit for review.`)
  return step(`Your turn: upload ${what}.`)
}

function olderCut(versionNumber: number | null | undefined): NextStep {
  const which = typeof versionNumber === "number" ? `the latest cut (Version ${versionNumber})` : "the latest cut"
  return step(`Applies to ${which}, not the one on screen.`, SWITCH_TO_LATEST)
}

/** A board manager on Submitted for review, Internal feedback fixed or Client feedback fixed. */
function managerDecision(
  input: NextStepInput,
  status: string,
  doc: boolean,
  isAssignee: boolean,
  ready: boolean,
  maySend: boolean,
  v: string
): NextStep {
  if (!input.hasVersion) {
    if (isAssignee) return step(UPLOAD_FIRST)
    // D11: link-only work goes back through the stage menu (checkManualMove: a manager's A2 → Revision needs an editor).
    if (!doc && status === S.A2 && input.assigneeId) return step(NO_VERSION_SEND_BACK)
    return step(NO_VERSION)
  }
  if (!ready) return step(PROCESSING, DECISION_OPENS)
  if (doc) {
    // Documents: Request changes and Approve at Submitted for review / Internal feedback fixed (document-review-view).
    if (status === S.A7) return step(`Ready for review: ${v}.`, DOC_RESOLVING)
    return step(managerStep(input, `review ${v}, then approve or request changes.`), DOC_PORTAL, DOC_RESOLVING)
  }
  if (input.sendingOlderCut && maySend) return olderCut(input.versionNumber)
  if (!maySend) return step(`Ready for review: ${v}.`, RESOLVING_NOT_APPROVING)
  // Request changes is offered at A2 and A4 only (video-review-view canRequestChanges).
  if (status === S.A7) return step(managerStep(input, `review ${v}, then approve & send.`), RESOLVING_NOT_APPROVING)
  return step(managerStep(input, `review ${v}, then approve & send or request changes.`), RESOLVING_NOT_APPROVING)
}

/* ---- the single lime button (PLAN §2.5, WP1.C/WP1.D) ---- */

export type LimeAction = "start" | "submit" | "approve-send" | "mark-complete" | "upload" | "confirm-fix"

export interface LimeInput {
  status: string | null | undefined
  /** The viewer is the task's assignee (upload is theirs). */
  isAssignee: boolean
  /**
   * CO-13 — the fix is uploaded and finished ({@link NextStepInput.fixUploaded}): at Fixing internal feedback and Client
   * requested changes the assignee's next press is Confirm fix done, so the lime moves there from Upload.
   */
  fixUploaded?: boolean | null
  /**
   * The buttons this view renders right now — a button that isn't there is never lime. A document's "Approve" (it
   * completes the task) counts as `markComplete`. Request changes is never lime, so it has no field; Confirm fix done
   * is lime only for the assignee once the fix is uploaded (CO-13).
   */
  offered: {
    start?: boolean
    submit?: boolean
    approveSend?: boolean
    markComplete?: boolean
    upload?: boolean
    confirmFix?: boolean
  }
}

/**
 * Which one button is lime: Start on Assigned; Submit for review on In progress and Revision (never at Internal feedback
 * fixed, where Approve & send is the decision); Approve & send at Submitted for review, Internal feedback fixed and
 * Client feedback fixed; Mark complete when it's offered and Approve & send isn't lime (at Sent to client a client's
 * approval wins over re-sending a dead link); Upload for the editor of a fix round — or, once their fix is uploaded and
 * finished (CO-13), Confirm fix done. Anything else: none.
 */
export function limeAction(input: LimeInput): LimeAction | null {
  const { status, offered } = input
  if (!status) return null
  if (offered.start && NOT_STARTED_STATUSES.has(status)) return "start"
  if (offered.submit && (status === S.IN_PROGRESS || status === S.REVISION)) return "submit"
  if (offered.approveSend && DECISION_STATUSES.has(status)) return "approve-send"
  if (offered.approveSend && status === S.A5 && !offered.markComplete) return "approve-send"
  if (offered.markComplete) return "mark-complete"
  const fixRound = status === S.A3 || status === S.A6
  if (offered.confirmFix && input.isAssignee && fixRound && input.fixUploaded === true) return "confirm-fix"
  if (offered.upload && input.isAssignee && fixRound) return "upload"
  return null
}

/**
 * CO-13 — whether the fix is uploaded: a finished version newer than the newest version holding open notes. The same
 * fact the Confirm fix done dialog warns on (`fixNotUploadedYet`), from the open notes per live version. Null when it
 * isn't known: a count that couldn't be read, no open note anywhere (nothing says which version the fix answers), or no
 * finished version.
 */
export function fixUploadedFrom(
  counts: readonly { order: number; open: number | null }[],
  newestReadyVersionNumber: number | null | undefined
): boolean | null {
  if (typeof newestReadyVersionNumber !== "number") return null
  if (counts.some((c) => c.open === null)) return null
  let holding: number | null = null
  for (const c of counts) {
    if ((c.open ?? 0) > 0 && (holding === null || c.order > holding)) holding = c.order
  }
  if (holding === null) return null
  return newestReadyVersionNumber > holding
}

/* ---- D11 delivery link ---- */

function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/**
 * D11 / PLAN-REVIEW #1: the neutral "Delivery link" shows only while the task waits for review (Submitted for review)
 * with no version, and only for an http(s) link. `productLink` is not labelled as the editor's submission: Approve &
 * send overwrites it with the client review link (TaskRepository.casSendToClient).
 */
export function deliveryLinkShown(input: {
  status: string | null | undefined
  hasVersion: boolean
  productLink: string | null | undefined
}): boolean {
  return input.status === S.A2 && !input.hasVersion && isHttpUrl(input.productLink)
}

/* ---- B4r: who saved the link, and the note of the latest submission ---- */

/**
 * B4r — the submit note shows while the task waits for a review decision (Submitted for review, Internal feedback fixed,
 * Client feedback fixed). It is the note of the latest submission (`submitNote`; the server clears it when a later
 * submission had none — an automatic move into review, Confirm fix done), so it never reads as an older round's. Not on
 * a closed or archived task, and never for a blank note or a server before V101 (no field).
 */
export function submitNoteShown(input: {
  status: string | null | undefined
  isArchived?: boolean | null
  submitNote: string | null | undefined
}): boolean {
  if (!input.status || input.isArchived === true) return false
  if (!DECISION_STATUSES.has(input.status)) return false
  return typeof input.submitNote === "string" && input.submitNote.trim().length > 0
}
