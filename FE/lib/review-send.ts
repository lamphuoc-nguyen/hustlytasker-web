import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"

/**
 * The review page's sending flow (spec v2 §9.4, R5, R6, T1) in plain rules: what to tell the reviewer after an output
 * approval, what a refused Approve & send or Copy client link means, and which guided button the page offers. Pure, so
 * the rules are tested without rendering the page.
 */

/** Backend codes of the sending flow (ErrorCode 1560–1566). */
export const REVIEW_TASK_ALREADY_SENT = 1560
export const REVIEW_CLIENT_LINK_SEND_FIRST = 1561
export const TASK_CLIENT_REVIEW_NOTHING_TO_SEND = 1562
export const REVIEW_CLIENT_LINK_TASK_BOUND = 1563
export const REVIEW_CLIENT_LINK_GONE = 1564
export const REVIEW_SEND_HEAD_CHANGED = 1565
export const REVIEW_SELF_APPROVAL_NOT_ALLOWED = 1566
/** The team's permissions keep the client link with an admin (REVIEW_CLIENT_LINK_NOT_ALLOWED). */
export const REVIEW_CLIENT_LINK_NOT_ALLOWED = 1402

/** T1 — what happened to a parent deliverable after one of its outputs was approved (`AssetStatusResponse.parentAdvance`). */
export type ParentAdvance = "SENT" | "NEEDS_SENDER" | "OUTPUTS_PENDING" | "SKIPPED"

export interface ReviewNotice {
  type: "success" | "info"
  title: string
  description?: string
}

/** The toast after an output approval, or null when there is nothing to add (rule off, other outputs still pending). */
export function parentAdvanceNotice(advance: string | null | undefined): ReviewNotice | null {
  switch (advance) {
    case "SENT":
      return {
        type: "success",
        title: "All outputs approved — sent to the client",
        description: "The whole deliverable is on the client's link, and each output waits for their decision.",
      }
    case "NEEDS_SENDER":
      return {
        type: "info",
        title: "All outputs approved",
        description: "Someone who can send to the client needs to press Approve & send.",
      }
    case "SKIPPED":
      return {
        type: "info",
        title: "Approved",
        description: "Automatic send was skipped — see the status history.",
      }
    default:
      return null
  }
}

export interface SendFailure {
  message: string
  /** 1565: the head moved — offer a reload so the reviewer looks at the new cut before sending it. */
  offerReload: boolean
  /** 1560: someone else's send went through — re-read the task so the page shows where it is now. */
  reloadTask: boolean
}

/** Why Approve & send was refused, in English. */
export function approveSendFailure(err: unknown): SendFailure {
  switch (apiErrorCode(err)) {
    case REVIEW_SEND_HEAD_CHANGED:
      return { message: "A newer version arrived — reload to review it.", offerReload: true, reloadTask: false }
    case REVIEW_TASK_ALREADY_SENT:
      return {
        message: apiErrorMessage(err, "This task was just sent to the client. Reload to see the client link."),
        offerReload: false,
        reloadTask: true,
      }
    default:
      return {
        message: apiErrorMessage(err, "Couldn't send this video to the client."),
        offerReload: false,
        reloadTask: false,
      }
  }
}

export interface ClientLinkFailure {
  message: string
  /** 1564: the task is with the client but its link expired or was revoked — Approve & send re-sends it. */
  linkGone: boolean
}

/** Why Copy client link was refused, in English. */
export function clientLinkFailure(err: unknown): ClientLinkFailure {
  switch (apiErrorCode(err)) {
    case REVIEW_CLIENT_LINK_GONE:
      return {
        message: apiErrorMessage(err, "The client link expired or was revoked. Send it again with Approve & send."),
        linkGone: true,
      }
    case REVIEW_CLIENT_LINK_NOT_ALLOWED:
      return {
        message: "In this folder the client link stays with an Owner or Supervisor. Ask one of them to share it.",
        linkGone: false,
      }
    default:
      return { message: apiErrorMessage(err, "Couldn't get the client link."), linkGone: false }
  }
}

/**
 * R6 / 1566 — the task's own editor may not approve their own output (mark the cut Completed, or take that back) unless
 * the agency turned on Extended editor permissions, which is exactly when the backend lets them send to the client.
 */
export function selfApprovalBlocked(isAssignee: boolean, callerCanSendToClient: boolean): boolean {
  return isAssignee && !callerCanSendToClient
}

const ASSIGNED_STATUSES = new Set(["Nhận task", "Đã nhận task"])
/** Where Submit for review starts on a review page (the backend also accepts Internal feedback fixed). */
const SUBMITTABLE_STATUSES = new Set(["Đang thực hiện", "Revision"])

/**
 * The guided button a review page offers besides the review decisions (spec v2 §10: these work even when T4 locks the
 * status menu): Start for the editor of an Assigned task — Submit refuses to skip it — and Submit for review once a
 * cut (or the document) is ready. Never from Overdue: a manager decides that one.
 */
export function guidedReviewAction(input: {
  status: string | null
  isAssignee: boolean
  /** Admin, or the task's editor. */
  canManage: boolean
  /** A version finished processing (always true for a document). */
  ready: boolean
  /** The client asked for changes through the portal: a new upload comes first. */
  clientWantsChanges?: boolean
}): "start" | "submit" | null {
  const { status } = input
  if (!status) return null
  if (ASSIGNED_STATUSES.has(status)) return input.isAssignee ? "start" : null
  if (SUBMITTABLE_STATUSES.has(status) && input.canManage && input.ready && !input.clientWantsChanges) return "submit"
  return null
}

/**
 * R5 / 1565 — the cut Approve & send vouches for: the one on screen, sent as `expectedVersionId`. The server sends its
 * head (the newest ready version) and refuses when that isn't the cut the reviewer had on screen. While the newest
 * upload is still processing and no older cut is picked, the screen shows no cut and the head is what goes.
 *
 * `olderOnScreen`: the reviewer is looking at a cut other than the head — Approve & send would put a cut they aren't
 * looking at in front of the client, so the page points them to the latest version instead of sending.
 */
export function approveSendTarget(input: {
  /** The older cut picked in the version menu, or null for the latest. */
  viewVersionId: string | null
  /** The latest upload when it finished processing, else null. */
  readyVersionId: string | null
  /** TaskReviewAssetResponse.headVersionId — what the server sends. */
  headVersionId: string | null | undefined
}): { versionId: string | null; olderOnScreen: boolean } {
  const head = input.headVersionId ?? input.readyVersionId
  const onScreen = input.viewVersionId ?? input.readyVersionId ?? head
  return { versionId: onScreen, olderOnScreen: onScreen !== null && head !== null && onScreen !== head }
}
