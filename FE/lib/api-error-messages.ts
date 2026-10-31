import { ApiError } from "@/lib/api/client"

/**
 * English text for backend error codes. The backend writes its messages in Vietnamese, so the UI never shows
 * `err.message` — it shows the text below, or the caller's own English fallback for a code that isn't listed.
 */
export const API_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  // Accounts: signup (and Google sign-in, which ends on /login?error=oauth2) for an email or username already taken —
  // the email matched whatever its case (QA VQ-35)
  // Folders, brand groups, brands, projects and sub projects: a name already taken, a cap reached, an internal switch refused
  1107: "A folder with this name already exists in this agency.",
  1214: "A brand or project with this name already exists here.",
  1364: "This project already has a sub project with this name.",
  1365: "A project can have at most 100 sub projects.",
  1395: "This brand still has an active client portal link. Revoke it first, then make it internal.",
  1413: "A brand group with this name already exists.",
  1414: "An agency can have at most 50 brand groups.",
  1003: "Wrong email, username or password.",
  1006: "That code has expired. Request a new one.",
  1007: "That code isn't right or has been cancelled. Request a new one.",
  1008: "Choose a stronger password that meets the requirements.",
  1009: "Verify your email address before signing in.",
  1010: "Your new password must be different from the current one.",
  1194: "This unsubscribe link isn't valid or has expired.",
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
  1131: "That person isn't an active member of this agency.",
  1256: "That person isn't available at this task's deadline. Check their working hours and time off on the Availability page.",

  // Answering an invitation, to a folder or to the agency
  1111: "Someone just answered this invitation. Reload and try again.",
  1112: "This invitation no longer exists.",
  1113: "This invitation was already answered.",
  1114: "This invitation has expired. Ask for a new one.",
  1115: "You're a client of this agency, so you can't join it as a team member.",
  1227: "This agency is in the trash.",
  1273: "This agency has no seats left on its plan. Ask its Owner to add seats, then try again.",

  // The task's Manager, on create or on the task (QA VQ-16)
  1595: "The chosen manager isn't an Owner or Supervisor of this folder any more. Pick another manager.",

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
  1545: "A closed task can only be reopened by a manager, from the task itself.",
  1546: "Only an Assigned task can be started.",
  1547: "You can submit only from In progress, Revision or Internal feedback fixed.",
  1548: "This task is completed. Reopen it (change its status) before assigning or unassigning.",
  1549: "There is nothing to review yet. Upload a video (or save a version of the document) or add a delivery link, then submit for review. Raw footage and the delivery folder don't count.",

  // Start gate (V102): a content request on a task its assignee hasn't started while the folder requires Start first
  1550: "Press Start to open this task.",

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

  // Payroll periods (contract ka-api-contract.md §7). Codes whose meaning depends on the action (1197, 1199, 1200,
  // 1348, 1355, 1357, 1594, 1604) have a general text here; lib/payroll-errors.ts words them per action.
  1596: "Bonus tiers aren't valid. Use ranks 1 to 10, each once, with a percent from 0 to 100.",
  1603: "This payroll period wasn't found in this folder. Reload and pick another one.",
  1604: "This payroll period isn't open. Only an open period takes tasks or adjustments.",
  1605: "This period still has unfinished or unpaid tasks. Choose an open period to move them to.",
  1606: "A payroll period with this name already exists. Pick another name.",
  1607: "The base differs from the computed one. Add a reason for the change.",
  1608: "Some of these tasks aren't in the payroll period chosen for this invoice. Reload the list for that period.",
  1609: "Only an open period with no tasks, payments or invoices can be deleted.",
  // Video review R0: per-person access (Settings › Team permissions › Access) — D1 edits, D6 views, delegation
  1611: "That access setting isn't valid. Check the permission, the scope and the projects you picked.",
  1612: "You can't change access for this person.",
  1613: "Your delegation doesn't allow this. Ask the folder's Owner to extend it.",
  1614: "That delegation isn't valid. Pick at least one permission, a scope and the editors it covers.",
  1615: "This view or location is outside your current access. Your permissions have been refreshed.",
  1616: "The brief changed elsewhere. Choose which version to keep before saving again.",
  1197: "This payroll period doesn't allow this change. If it's locked, revert its bonuses first. If it's closed, move the task to an open period first.",
  1199: "There's nothing to pay in this period yet: no completed task with an editor.",
  1200: "That amount isn't valid for this payroll.",
  1201: "There's no recorded payment to revert.",
  1202: "Someone else just changed this payroll period. Reload and try again.",
  1203: "This folder isn't linked to an agency, so it has no payroll.",
  1348: "This task's editor was already paid in its period, so its money can't change.",
  1355: "Calculate bonuses first. That locks the period.",
  1357: "This period has recorded payments, or another period's adjustment points at it. Revert those first.",
  1512: "Payouts can't be made in this currency. Pick VND, USD, AUD, CAD, SGD, HKD, NZD, EUR, GBP or CNY.",
  // A task's price or pay in a currency the server doesn't bill in (the Pricing cell, and pricing at create)
  1511: "This currency isn't supported. Pick VND, USD, AUD, CAD, SGD, HKD, NZD, EUR, GBP or CNY.",

  // Access and limits the payroll and task-period screens can now meet
  1102: "Only the agency's Owner or Admins can do this.",
  1103: "You don't have access to this folder.",
  1109: "This folder isn't active.",
  1117: "That person isn't a member of this folder.",
  1125: "This task wasn't found. It may have been deleted.",
  // Also what an editor gets for changing a task's payroll period (owners and admins only)
  1126: "You don't have access to this task.",
  // The plan gates the payroll routes check (PAYROLL_FULL; writes are refused while a lapsed plan is in grace)
  1270: "Your agency's plan is in its grace period, so changes are paused. Renew the plan to make changes again.",
  1271: "Your agency's plan is locked. Renew it to use this again.",
  1272: "Your agency's plan doesn't include this feature.",
  // Plans & Billing: Resume (take back a cancellation) and buying again while a cancellation is pending
  1635: "There's no cancellation to undo — the plan is already active, or its paid period has ended.",
  1636: "Your plan is set to end with this period. Use Resume plan to keep it instead of buying it again.",
  // Video review R1: creating in a place — a task in a project subfolder (V08), a brand in a brand folder (V07)
  1363: "That sub project no longer exists. Reload the project and try again.",
  1366: "That sub project belongs to another project. Open the project the task is in.",
  1412: "That brand group no longer exists. Reload and try again.",
  1617: "Set up and activate this sub project before editing its own content.",
  1618: "This sub project is already active. Reload to see its content.",
  1619: "This copy request has already been used for a different selection. Preview the selection again.",
  1620: "You cannot copy or activate this selection. Check your permissions and any content already prepared in the sub project.",
  1621: "This copy can no longer be undone.",
  1622: "This sub project resource is unavailable. Reload and try again.",
  1623: "This task property is no longer available. Reload the task.",
  1624: "This resource is unavailable or invalid. Check the link or choose another file.",
  1625: "Finish uploading this file before attaching it.",
  1626: "Each resource field supports up to 20 items and each file can be up to 2 GB.",
  1627: "The source changed after your preview. Go back and preview the selection again before copying.",
  429: "Too many changes in a short time. Wait a few minutes and try again.",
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
