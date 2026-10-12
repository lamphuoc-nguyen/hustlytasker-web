import { ApiError } from "@/lib/api/client"

/**
 * English text for backend error codes. The backend writes its messages in Vietnamese, so the UI never shows
 * `err.message` — it shows the text below, or the caller's own English fallback for a code that isn't listed.
 */
export const API_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  // Accounts: signup (and Google sign-in, which ends on /login?error=oauth2) for an email or username already taken —
  // the email matched whatever its case (QA VQ-35)
  1002: "An account with this email or username already exists. Sign in or reset your password.",
  // Acting as another user (impersonation): their password, profile, MCP tokens and "sign out everywhere" (r3-final) are
  // theirs to change
  1252: "You can't do this while acting as another user. Switch back to your own account first.",

  // Moving a task by hand (status menu, board drag, bulk bar)
  1127: "That isn't a valid status.",
  1128: "Someone else changed this task. Reload and try again.",
  1129: "You can only move tasks assigned to you.",
  1130: "Only a manager can move a task to this status.",
  1136: "Add a link to your work when you hand it in.",
  1158: "This task isn't waiting for a fix.",
  1287: "Only a manager can send feedback back for fixing.",

  // Assigning (or creating a task with an assignee)
  1131: "That person isn't in this workspace.",
  1132: "That person can't take new tasks while they're on rank D.",
  1256: "That person isn't available at this task's deadline. Check their working hours and time off on the Availability page.",

  // The task's Manager, on create or on the task (QA VQ-16)
  1595: "The chosen manager isn't an owner or admin of this workspace any more. Pick another manager.",

  // Workspace settings
  1520: "Days before a reminder must be a whole number from 1 to 30.",

  // Task status
  1530: "Assign someone to this task before changing its status.",
  1531: "This task is cancelled. Restore it first.",
  1540: "Your agency locked status changes for editors. Use Start, Submit for review or Confirm fix done.",
  1541: "This task is overdue. A manager will decide the next step.",
  1542: "Press Start before you submit for review.",
  1543: "Use Confirm fix done to report that the feedback is fixed.",
  1544: "Send the task to the client with Approve & send on the review page first.",
  1545: "A closed task can only be reopened by an admin on the task itself.",
  1546: "Only an Assigned task can be started.",
  1547: "You can submit only from In progress, Revision or Internal feedback fixed.",
  1548: "This task is completed. Reopen it (change its status) before assigning or unassigning.",

  // Sending to the client
  1560: "This task was just sent to the client. Reload to see the client link.",
  1561: "This version hasn't been sent to the client yet. Use Approve & send before copying the link.",
  1562: "There's no finished video to send yet. Upload a version first.",
  1563: "The client link can only be recreated with Approve & send. It can't be reopened or renamed here.",
  1564: "The client link expired or was revoked. Send it again with Approve & send.",
  1565: "A newer version came in. Reload and review it before sending to the client.",
  1566: "You can't approve your own video. Someone who can send to the client will review it.",

  // Client contacts and invites
  1580: "Contact not found.",
  1581: "Enter a valid email address.",
  1582: "Enter the phone number in international format, e.g. +14155550123.",
  1583: "Use a Slack incoming webhook URL (https://hooks.slack.com/services/...).",
  1584: "Add the email, phone number or Slack webhook before turning that channel on.",
  1585: "That project doesn't belong to this brand.",
  1586: "This contact is archived.",
  1587: "Invite not found.",
  1588: "This contact is archived or doesn't belong to this task's brand or project.",
  1589: "Add this task to a brand before inviting the client.",
  1590: "Internal brands have no client to invite.",
  1591: "This link is no longer valid.",
  1592: "This unsubscribe link isn't valid.",

  // Money (QA VQ-02, VQ-04)
  1211: "This invoice has payments recorded against it. Delete those payments first, then void it.",
  1593: "This invoice was voided, so it can't take a payment.",
  1594: "This payment is already recorded. Revert it first to record different amounts.",
  // Money (QA VQ-03, VQ-05, VQ-06)
  1600: "This payment was already submitted with different details. Check the payments list, then try again.",
  1601: "Value and wage are the same amount. Enter it once, or enter the same number in both.",
  1602: "One of these tasks was cancelled or archived, so it can't be billed. Reload the list.",
}

/**
 * English message for a bare backend code — a bulk result row carries `code` without an error object. `fallback` for a
 * missing or unknown code.
 */
export function apiCodeMessage(code: number | null | undefined, fallback: string): string {
  return (code != null && API_ERROR_MESSAGES[code]) || fallback
}

/** The backend error code carried by `err`, if it is an API error with one. */
export function apiErrorCode(err: unknown): number | undefined {
  return err instanceof ApiError ? err.code : undefined
}

/**
 * English message for a failed API call: the text for its backend code, or `fallback` (English, written by the caller)
 * for anything else — network failures, unknown codes and errors without a code. Never the raw backend message.
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  const code = apiErrorCode(err)
  return (code !== undefined && API_ERROR_MESSAGES[code]) || fallback
}
