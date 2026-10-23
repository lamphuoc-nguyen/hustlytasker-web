import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { TASK_STATUSES } from "@/lib/api/types"
import { guidedReviewAction } from "@/lib/review-send"
import { COLUMN_TITLES, DROP_COLUMN_TO_STATUS } from "@/lib/task-status"
import { checkManualMove } from "@/lib/task-transition-rules"
import {
  NO_VERSION_SEND_BACK,
  deliveryLinkShown,
  fixUploadedFrom,
  guidedActionOf,
  limeAction,
  nextStep,
  submitNoteShown,
  type LimeAction,
  type LimeInput,
  type NextStep,
  type NextStepInput,
  type NextStepViewer,
} from "@/lib/next-step"
import { ASSIGNED_LEGACY, CANCELLED_LEGACY, turnLabel, whoseTurn, type TurnSettings } from "@/lib/task-turn"

const WAITING = "Đang đợi giao"
const ASSIGNED = "Nhận task"
const IN_PROGRESS = "Đang thực hiện"
const REVISION = "Revision"
const OVERDUE = "Quá hạn"
const COMPLETED = "Hoàn tất"
const CANCELLED = "Đã huỷ"
const A2 = "Đã nộp video (nội bộ)"
const A3 = "Đang sửa feedback (nội bộ)"
const A4 = "Đã sửa feedback (nội bộ)"
const A5 = "Đã gửi video (khách)"
const A6 = "Đã nhận feedback (khách)"
const A7 = "Đã sửa feedback (khách)"
const ALL_STATUSES = [...TASK_STATUSES, ASSIGNED_LEGACY, CANCELLED_LEGACY]

const EDITOR = "ed-1"
const MANAGER = "mgr-1"
const OTHER = "other-1"
const NAMES = { assignee: "Lan", manager: "Minh" }

const OWNER = "owner-1"

const AS = {
  assignee: { userId: EDITOR, isBoardManager: false },
  manager: { userId: MANAGER, isBoardManager: true },
  other: { userId: OTHER, isBoardManager: false },
  /** A board manager who isn't this task's Manager: the chip names the Manager, so no "Your turn" claim. */
  otherManager: { userId: OWNER, isBoardManager: true },
} satisfies Record<string, NextStepViewer>

const OFF: TurnSettings = {
  moveToReviewWhenReady: false,
  moveOnClientChanges: false,
  autoSubmitRevisedVersions: false,
  extendedEditorPermissions: false,
  supervisorReviewEveryRound: false,
}
const C1_ON: TurnSettings = { ...OFF, moveToReviewWhenReady: true }
const T3_ON: TurnSettings = { ...OFF, autoSubmitRevisedVersions: true }

// The strings that must stay word for word (moved from video-review-view.tsx / document-review-view.tsx, or PLAN WP0.2).
const E1_HELP = "A cut that finishes processing before you press Start moves the task to Overdue and tells your manager."
const V1_HELP = "When it's ready, the task moves to Submitted for review by itself."
const SUBMIT_AFTER_HELP = "When it's ready, press Submit for review."
const T3_HELP = "When it's ready, the open notes are marked resolved and the task moves on by itself."
const V7_HELP = "When it's ready, the task moves back to Submitted for review by itself."
const OVERDUE_HELP = "A new version doesn't move it out of Overdue — a manager does."
const RESOLVING = "Resolving comments doesn't approve the cut."
const SEND_NOT_YOURS = "Approve & send isn't yours here — this folder keeps sending to the client with a manager."
const DECISIONS_BELONG = "Decisions on this cut belong to the task's editor and the folder's managers."
const WITH_CLIENT_HELP = "It comes back when they approve or ask for changes — or when a new version is uploaded."
const COMPLETE_HELP = "New comments and versions don't reopen it — a manager can, from the stage menu."
const CONFIRM_AFTER_HELP = "When it's ready, press Confirm fix done."
const PROCESSING = "This version is still processing."
const DOC_PORTAL = "Documents aren't shown on the client portal — approving completes the task for the team."
const DOC_RESOLVING = "Resolving comments doesn't approve the document."
const DOC_FREEZES = "Submitting for review freezes the draft as the next version."

const input = (status: string, viewer: NextStepViewer, extra: Partial<NextStepInput> = {}): NextStepInput => ({
  status,
  kind: "MEDIA",
  assigneeId: EDITOR,
  managerId: MANAGER,
  clientReview: null,
  settings: OFF,
  viewer,
  names: NAMES,
  hasVersion: true,
  versionNumber: 3,
  ready: true,
  ...extra,
})

type Case = [name: string, NextStepInput, NextStep]

const cases: Case[] = [
  // ---- Waiting to assign / Assigned (Table A row Assigned: C1 on → E1 Overdue, managers told; off → stays)
  ["Waiting to assign · manager", input(WAITING, AS.manager, { assigneeId: null }), { line: "No editor yet. Assign one to get it started." }],
  ["Waiting to assign · other", input(WAITING, AS.other, { assigneeId: null }), { line: "No editor yet." }],
  [
    "Assigned · assignee · C1 on (E1)",
    input(ASSIGNED, AS.assignee, { hasVersion: false, settings: C1_ON }),
    { line: "Your turn: press Start, then upload your cut.", help: [E1_HELP] },
  ],
  ["Assigned · assignee · C1 off: no Overdue warning (PLAN-REVIEW #4)", input(ASSIGNED, AS.assignee, { hasVersion: false }), { line: "Your turn: press Start, then upload your cut." }],
  ["Assigned · assignee · switches unknown", input(ASSIGNED, AS.assignee, { hasVersion: false, settings: null }), { line: "Your turn: press Start, then upload your cut." }],
  ["Assigned · assignee · a cut already uploaded", input(ASSIGNED, AS.assignee), { line: "Press Start first — then submit this cut for review." }],
  ["legacy Assigned · assignee", input(ASSIGNED_LEGACY, AS.assignee, { hasVersion: false, settings: C1_ON }), { line: "Your turn: press Start, then upload your cut.", help: [E1_HELP] }],
  ["Assigned · manager", input(ASSIGNED, AS.manager), { line: "Waiting for Lan to press Start." }],
  ["Assigned · other, name not loaded", input(ASSIGNED, AS.other, { names: {} }), { line: "Waiting for the editor to press Start." }],
  ["Assigned · document · assignee (no C1: a draft is no cut)", input(ASSIGNED, AS.assignee, { kind: "DOCUMENT", settings: C1_ON }), { line: "Your turn: press Start, then write the document." }],

  // ---- In progress / Revision (Table A V1: C1 on → Submitted for review; off → stays)
  ["In progress · assignee · C1 on (V1)", input(IN_PROGRESS, AS.assignee, { hasVersion: false, settings: C1_ON }), { line: "Your turn: upload your cut.", help: [V1_HELP] }],
  ["In progress · assignee · C1 off", input(IN_PROGRESS, AS.assignee, { hasVersion: false }), { line: "Your turn: upload your cut, then press Submit for review." }],
  ["In progress · assignee · C1 unknown", input(IN_PROGRESS, AS.assignee, { hasVersion: false, settings: null }), { line: "Your turn: upload your cut." }],
  ["In progress · assignee · processing · C1 on", input(IN_PROGRESS, AS.assignee, { ready: false, settings: C1_ON }), { line: "This version is still processing.", help: [V1_HELP] }],
  ["In progress · assignee · processing · C1 off", input(IN_PROGRESS, AS.assignee, { ready: false }), { line: "This version is still processing.", help: [SUBMIT_AFTER_HELP] }],
  ["In progress · assignee · ready cut, Submit offered", input(IN_PROGRESS, AS.assignee, { guidedAction: "submit" }), { line: "Submit for review when this cut is ready for a reviewer." }],
  ["In progress · assignee · Submit offered but no cut (header link submit)", input(IN_PROGRESS, AS.assignee, { guidedAction: "submit", hasVersion: false }), { line: "Your turn: upload your cut, then press Submit for review." }],
  ["In progress · manager · ready cut, Submit offered", input(IN_PROGRESS, AS.manager, { guidedAction: "submit" }), { line: "Submit for review when this cut is ready for a reviewer." }],
  ["In progress · manager", input(IN_PROGRESS, AS.manager, { hasVersion: false }), { line: "Lan is working on it." }],
  ["In progress · other", input(IN_PROGRESS, AS.other), { line: "Lan is working on it." }],
  ["In progress · nobody on the task", input(IN_PROGRESS, AS.manager, { assigneeId: null }), { line: "No editor on this task." }],
  ["In progress · document · Submit offered", input(IN_PROGRESS, AS.assignee, { kind: "DOCUMENT", guidedAction: "submit" }), { line: "Your turn: press Submit for review when the draft is ready.", help: [DOC_FREEZES] }],
  [
    "In progress · document · manager, Submit offered (the draft is the assignee's: no 'Your turn')",
    input(IN_PROGRESS, AS.manager, { kind: "DOCUMENT", guidedAction: "submit" }),
    { line: "Press Submit for review when the draft is ready.", help: [DOC_FREEZES] },
  ],
  ["Revision · assignee · C1 on", input(REVISION, AS.assignee, { hasVersion: false, settings: C1_ON }), { line: "Your turn: upload a new version.", help: [V1_HELP] }],
  ["Revision · assignee · C1 off", input(REVISION, AS.assignee, { hasVersion: false }), { line: "Your turn: upload a new version, then press Submit for review." }],
  [
    "Revision with the client's CHANGES · assignee · C1 on (V7 clears the mark, C1 moves it)",
    input(REVISION, AS.assignee, { clientReview: "CHANGES", settings: C1_ON, guidedAction: null }),
    { line: "The client asked for changes. Your turn: upload a new version.", help: [V1_HELP] },
  ],
  [
    "Revision with the client's CHANGES · assignee · C1 off (the mark clears, Submit is next)",
    input(REVISION, AS.assignee, { clientReview: "CHANGES" }),
    { line: "The client asked for changes. Your turn: upload a new version.", help: [SUBMIT_AFTER_HELP] },
  ],
  [
    "Revision with the client's CHANGES · assignee · the fix is processing (no second upload asked)",
    input(REVISION, AS.assignee, { clientReview: "CHANGES", ready: false }),
    { line: "The client asked for changes. This version is still processing.", help: [SUBMIT_AFTER_HELP] },
  ],
  ["Revision with CHANGES on a list item · assignee", input(REVISION, AS.assignee, { clientReview: undefined, clientChangesOpen: true, settings: null }), { line: "The client asked for changes. Your turn: upload a new version." }],
  ["Revision · manager", input(REVISION, AS.manager, { hasVersion: false }), { line: "Lan is working on the changes." }],
  ["Revision with CHANGES · manager", input(REVISION, AS.manager, { clientReview: "CHANGES" }), { line: "The client asked for changes. It's with Lan." }],
  ["Revision · other, name not loaded", input(REVISION, AS.other, { names: {} }), { line: "The editor is working on the changes." }],

  // ---- Overdue (TaskTransitionGuard 1541; a finished cut never moves it)
  ["Overdue · manager", input(OVERDUE, AS.manager), { line: "Your turn: decide what happens next, from the stage menu." }],
  ["Overdue · assignee", input(OVERDUE, AS.assignee), { line: "Minh decides what happens next.", help: [OVERDUE_HELP] }],
  ["Overdue · other, no Manager", input(OVERDUE, AS.other, { managerId: null }), { line: "A manager decides what happens next." }],
  ["Overdue · a board manager who isn't the task's Manager (the chip says with Minh)", input(OVERDUE, AS.otherManager), { line: "Decide what happens next, from the stage menu." }],
  ["Overdue · a board manager, the task has no Manager (the chip says with a manager)", input(OVERDUE, AS.otherManager, { managerId: null }), { line: "Your turn: decide what happens next, from the stage menu." }],

  // ---- Submitted for review (Table C: Request changes + Approve & send; D11)
  ["A2 · manager · no version (D11)", input(A2, AS.manager, { hasVersion: false }), { line: NO_VERSION_SEND_BACK }],
  ["A2 · manager · no version, nobody on the task (R4 refuses the move)", input(A2, AS.manager, { hasVersion: false, assigneeId: null }), { line: "No version yet — there's nothing to decide on." }],
  ["A2 · manager who is the assignee · no version", input(A2, { userId: EDITOR, isBoardManager: true }, { hasVersion: false }), { line: "Upload a version — there's nothing to decide on yet." }],
  ["A2 · manager · processing", input(A2, AS.manager, { ready: false, callerCanSendToClient: true }), { line: "This version is still processing.", help: ["The decision opens once it's ready to watch."] }],
  [
    "A2 · manager · ready, may send",
    input(A2, AS.manager, { callerCanSendToClient: true }),
    { line: "Your turn: review V3, then approve & send or request changes.", help: [RESOLVING] },
  ],
  [
    "A2 · manager · an older cut on screen",
    input(A2, AS.manager, { callerCanSendToClient: true, sendingOlderCut: true, versionNumber: 4 }),
    { line: "Applies to the latest cut (Version 4), not the one on screen.", help: ["Switch to it to approve & send."] },
  ],
  ["A2 · manager · send unknown", input(A2, AS.manager), { line: "Ready for review: V3.", help: [RESOLVING] }],
  [
    "A2 · a board manager who isn't the task's Manager · may send",
    input(A2, AS.otherManager, { callerCanSendToClient: true }),
    { line: "Review V3, then approve & send or request changes.", help: [RESOLVING] },
  ],
  [
    "A2 · a board manager · the task has no Manager · may send",
    input(A2, AS.otherManager, { managerId: null, callerCanSendToClient: true }),
    { line: "Your turn: review V3, then approve & send or request changes.", help: [RESOLVING] },
  ],
  [
    "A2 · assignee · extended permissions off (server says no)",
    input(A2, AS.assignee, { callerCanSendToClient: false }),
    { line: "With Minh for review.", help: [SEND_NOT_YOURS] },
  ],
  [
    "A2 · assignee · extended permissions on and allowed (server says yes)",
    input(A2, AS.assignee, { callerCanSendToClient: true, settings: { ...OFF, extendedEditorPermissions: true } }),
    { line: "You may approve & send V3, or wait for Minh's review.", help: [RESOLVING] },
  ],
  ["A2 · assignee · send unknown", input(A2, AS.assignee), { line: "With Minh for review." }],
  ["A2 · assignee · may send but still processing", input(A2, AS.assignee, { callerCanSendToClient: true, ready: false }), { line: "With Minh for review." }],
  ["A2 · assignee · no Manager on the task", input(A2, AS.assignee, { managerId: null, callerCanSendToClient: false }), { line: "With a manager for review.", help: [SEND_NOT_YOURS] }],
  ["A2 · other", input(A2, AS.other, { callerCanSendToClient: false }), { line: "With Minh for review.", help: [DECISIONS_BELONG] }],
  [
    "A2 · document · manager",
    input(A2, AS.manager, { kind: "DOCUMENT" }),
    { line: "Your turn: review V3, then approve or request changes.", help: [DOC_PORTAL, DOC_RESOLVING] },
  ],
  ["A2 · document · assignee", input(A2, AS.assignee, { kind: "DOCUMENT" }), { line: "With Minh for review." }],
  [
    "A2 · document · a board manager who isn't the task's Manager",
    input(A2, AS.otherManager, { kind: "DOCUMENT" }),
    { line: "Review V3, then approve or request changes.", help: [DOC_PORTAL, DOC_RESOLVING] },
  ],

  // ---- Fixing internal feedback (Table A: T3 for the uploader; otherwise Confirm fix done)
  ["A3 · assignee · T3 on", input(A3, AS.assignee, { settings: T3_ON }), { line: "Your turn: upload a new version with the fixes.", help: [T3_HELP] }],
  ["A3 · assignee · T3 off", input(A3, AS.assignee), { line: "Your turn: upload a new version, then press Confirm fix done." }],
  ["A3 · assignee · T3 unknown", input(A3, AS.assignee, { settings: null }), { line: "Your turn: upload a new version with the fixes." }],
  ["A3 · assignee · the fix is processing · T3 on", input(A3, AS.assignee, { settings: T3_ON, ready: false }), { line: PROCESSING, help: [T3_HELP] }],
  ["A3 · assignee · the fix is processing · T3 off (Table A: stays, Confirm fix done)", input(A3, AS.assignee, { ready: false }), { line: PROCESSING, help: [CONFIRM_AFTER_HELP] }],
  ["A3 · assignee · the fix is processing · T3 unknown", input(A3, AS.assignee, { settings: null, ready: false }), { line: PROCESSING }],
  ["A3 · manager", input(A3, AS.manager, { settings: T3_ON }), { line: "With Lan for fixes." }],
  ["A3 · other", input(A3, AS.other), { line: "With Lan for fixes." }],
  ["A3 · document · assignee", input(A3, AS.assignee, { kind: "DOCUMENT", settings: T3_ON }), { line: "Your turn: edit the draft, then press Changes made — review again." }],

  // ---- Internal feedback fixed
  ["A4 · manager · may send", input(A4, AS.manager, { callerCanSendToClient: true }), { line: "Your turn: review V3, then approve & send or request changes.", help: [RESOLVING] }],
  ["A4 · assignee · may send", input(A4, AS.assignee, { callerCanSendToClient: true }), { line: "You may approve & send V3, or wait for Minh's review.", help: [RESOLVING] }],
  ["A4 · other", input(A4, AS.other), { line: "With Minh for review.", help: [DECISIONS_BELONG] }],

  // ---- Sent to client (Table B; V7 for a new cut)
  ["A5 · awaiting · assignee", input(A5, AS.assignee, { clientReview: "AWAITING" }), { line: "It's with the client now.", help: [WITH_CLIENT_HELP] }],
  // No mark at A5 is an old row (every send writes AWAITING): a new cut moves it only through a live link (V7) or C1 (V1).
  ["A5 · no mark · manager · C1 off: no 'new version' promise", input(A5, AS.manager, { clientReview: null, callerCanSendToClient: true }), { line: "It's with the client now." }],
  ["A5 · no mark · assignee · C1 on (V1 takes A5 to Submitted for review)", input(A5, AS.assignee, { clientReview: null, settings: C1_ON }), { line: "It's with the client now.", help: [WITH_CLIENT_HELP] }],
  ["A5 · no mark · other · switches unknown", input(A5, AS.other, { clientReview: null, settings: null }), { line: "It's with the client now." }],
  ["A5 · awaiting · C1 off: V7 needs only the mark", input(A5, AS.other, { clientReview: "AWAITING" }), { line: "It's with the client now.", help: [WITH_CLIENT_HELP] }],
  ["A5 · approved · manager", input(A5, AS.manager, { clientReview: "APPROVED" }), { line: "Client approved V3. Mark complete." }],
  ["A5 · approved · manager, number unknown", input(A5, AS.manager, { clientReview: "APPROVED", versionNumber: null }), { line: "Client approved. Mark complete." }],
  ["A5 · approved · assignee", input(A5, AS.assignee, { clientReview: "APPROVED" }), { line: "Approved by the client · a manager marks it complete." }],
  ["A5 · approved · other", input(A5, AS.other, { clientReview: "APPROVED" }), { line: "Approved by the client · a manager marks it complete." }],
  [
    "A5 · CHANGES (C2 off) · assignee — V7 always pulls it back",
    input(A5, AS.assignee, { clientReview: "CHANGES" }),
    { line: "The client asked for changes. Your turn: upload a new version.", help: [V7_HELP] },
  ],
  [
    "A5 · CHANGES · assignee · the fix is processing",
    input(A5, AS.assignee, { clientReview: "CHANGES", ready: false }),
    { line: "The client asked for changes. This version is still processing.", help: [V7_HELP] },
  ],
  ["A5 · CHANGES · manager", input(A5, AS.manager, { clientReview: "CHANGES", callerCanSendToClient: true, clientLinkGone: true }), { line: "The client asked for changes. It's with Lan." }],
  [
    "A5 · link gone · someone who may send",
    input(A5, AS.manager, { clientReview: "AWAITING", callerCanSendToClient: true, clientLinkGone: true }),
    { line: "The client link expired or was revoked.", help: ["Approve & send gives the client a new one."] },
  ],
  ["A5 · link gone · the server says no send", input(A5, AS.assignee, { clientReview: "AWAITING", callerCanSendToClient: false, clientLinkGone: true }), { line: "It's with the client now.", help: [WITH_CLIENT_HELP] }],
  ["A5 · approved beats a dead link", input(A5, AS.manager, { clientReview: "APPROVED", callerCanSendToClient: true, clientLinkGone: true }), { line: "Client approved V3. Mark complete." }],
  ["A5 · list item before B1", input(A5, AS.other, { clientReview: undefined, clientChangesOpen: false }), { line: "Sent to the client." }],

  // ---- Client requested changes (PLAN-REVIEW #5: the next step is the upload, V7 + T3)
  ["A6 · assignee · T3 on", input(A6, AS.assignee, { clientReview: "CHANGES", settings: T3_ON }), { line: "Your turn: upload a new version with the fixes.", help: [T3_HELP] }],
  [
    "A6 · assignee · T3 off, the client holds a mark → V7 to Submitted for review",
    input(A6, AS.assignee, { clientReview: "CHANGES" }),
    { line: "Your turn: upload a new version with the fixes.", help: [V7_HELP] },
  ],
  ["A6 · assignee · T3 off, no mark (depends on a live link)", input(A6, AS.assignee, { clientReview: null }), { line: "Your turn: upload a new version with the fixes." }],
  ["A6 · assignee · T3 unknown", input(A6, AS.assignee, { clientReview: "CHANGES", settings: null }), { line: "Your turn: upload a new version with the fixes." }],
  ["A6 · assignee · the fix is processing · T3 on", input(A6, AS.assignee, { clientReview: "CHANGES", settings: T3_ON, ready: false }), { line: PROCESSING, help: [T3_HELP] }],
  ["A6 · assignee · the fix is processing · T3 off, the client holds a mark", input(A6, AS.assignee, { clientReview: "CHANGES", ready: false }), { line: PROCESSING, help: [V7_HELP] }],
  ["A6 · manager", input(A6, AS.manager, { clientReview: "CHANGES" }), { line: "The client asked for changes. It's with Lan." }],
  ["A6 · nobody on the task", input(A6, AS.other, { assigneeId: null }), { line: "The client asked for changes. No editor on this task." }],

  // ---- Client feedback fixed (Approve & send only; Request changes is A2/A4)
  ["A7 · manager · may send", input(A7, AS.manager, { callerCanSendToClient: true }), { line: "Your turn: review V3, then approve & send.", help: [RESOLVING] }],
  ["A7 · assignee · may send", input(A7, AS.assignee, { callerCanSendToClient: true }), { line: "You may approve & send V3, or wait for Minh's review.", help: [RESOLVING] }],
  [
    "A7 · assignee · supervisor review every round (server says no)",
    input(A7, AS.assignee, { callerCanSendToClient: false, settings: { ...OFF, extendedEditorPermissions: true, supervisorReviewEveryRound: true } }),
    { line: "With Minh for review.", help: [SEND_NOT_YOURS] },
  ],
  ["A7 · other", input(A7, AS.other, { callerCanSendToClient: false }), { line: "With Minh for review.", help: [DECISIONS_BELONG] }],
  ["A7 · a board manager who isn't the task's Manager · may send", input(A7, AS.otherManager, { callerCanSendToClient: true }), { line: "Review V3, then approve & send.", help: [RESOLVING] }],

  // ---- Closed and unknown
  ["Completed", input(COMPLETED, AS.manager), { line: "This task is complete.", help: [COMPLETE_HELP] }],
  ["Cancelled", input(CANCELLED, AS.assignee), { line: "This task is cancelled." }],
  ["legacy Cancelled", input(CANCELLED_LEGACY, AS.other), { line: "This task is cancelled." }],
  ["archived", input(IN_PROGRESS, AS.assignee, { isArchived: true }), { line: "This task is archived." }],
  ["a status this UI doesn't know", input("HIDDEN", AS.manager), { line: 'Nothing to decide while the task is "HIDDEN".' }],
]

describe("nextStep — status × relation × switches", () => {
  it.each(cases)("%s", (_name, given, expected) => {
    expect(nextStep(given)).toEqual(expected)
  })

  it("covers every status the server recognizes, for all three relations", () => {
    const covered = new Map<string, Set<string>>()
    for (const [, given] of cases) {
      const relation = given.viewer.isBoardManager ? "manager" : given.viewer.userId === EDITOR ? "assignee" : "other"
      covered.set(given.status as string, (covered.get(given.status as string) ?? new Set()).add(relation))
    }
    for (const status of ALL_STATUSES) expect(covered.has(status), status).toBe(true)
    for (const status of [ASSIGNED, IN_PROGRESS, REVISION, OVERDUE, A2, A3, A4, A5, A6, A7]) {
      expect(covered.get(status), status).toEqual(new Set(["assignee", "manager", "other"]))
    }
  })
})

describe("nextStep — the D11 line names a path the stage menu really offers", () => {
  it("In Revisions writes Revision, and a manager may move Submitted for review there", () => {
    expect(COLUMN_TITLES.revisions).toBe("In Revisions")
    expect(DROP_COLUMN_TO_STATUS.revisions).toBe(REVISION)
    expect(checkManualMove({ status: A2, assigneeId: EDITOR }, REVISION, { isAdmin: true, userId: MANAGER, editorsLocked: false }).ok).toBe(true)
    // R4: with nobody on the task the move is refused — and the line isn't said.
    expect(checkManualMove({ status: A2, assigneeId: null }, REVISION, { isAdmin: true, userId: MANAGER, editorsLocked: false }).ok).toBe(false)
  })
})

describe("nextStep — every combination (statuses × relation × mark × C1, C2, T3, extended, every round × send × version × kind)", () => {
  const VIEWERS: [string, NextStepViewer][] = [
    ["assignee", AS.assignee],
    ["manager", AS.manager],
    ["other", AS.other],
    ["manager+assignee", { userId: EDITOR, isBoardManager: true }],
    ["another board manager", AS.otherManager],
  ]
  const MARKS: (string | null)[] = [null, "AWAITING", "CHANGES", "APPROVED"]
  const BOOLS = [true, false]
  const SENDS: (boolean | undefined)[] = [true, false, undefined]
  const FORBIDDEN = /e-?mail|whats ?app|slack|zalo|sync|\badmins?\b|\bAI\b|payment|schedul|notif/i

  it("keeps lines short and true, and branches only on the switches it may", () => {
    // Plain checks collected into one list: ~370k combinations stay fast, and a failure still names its case.
    const failures: string[] = []
    const check = (ok: boolean, rule: string, where: string) => {
      if (!ok && failures.length < 20) failures.push(`${rule} — ${where}`)
    }
    let checked = 0
    for (const status of ALL_STATUSES)
      for (const [relation, viewer] of VIEWERS)
        for (const clientReview of MARKS)
          for (const c1 of BOOLS)
            for (const c2 of BOOLS)
              for (const t3 of BOOLS)
                for (const extended of BOOLS)
                  for (const every of BOOLS)
                    for (const send of SENDS)
                      for (const hasVersion of BOOLS)
                        for (const ready of BOOLS)
                          for (const kind of ["MEDIA", "DOCUMENT"] as const) {
                            const isAssignee = viewer.userId === EDITOR
                            const isManager = viewer.isBoardManager === true
                            const settings: TurnSettings = {
                              moveToReviewWhenReady: c1,
                              moveOnClientChanges: c2,
                              autoSubmitRevisedVersions: t3,
                              extendedEditorPermissions: extended,
                              supervisorReviewEveryRound: every,
                            }
                            const guidedAction = guidedReviewAction({
                              status,
                              isAssignee,
                              canManage: isAssignee || isManager,
                              ready: kind === "DOCUMENT" || ready,
                              clientWantsChanges: clientReview === "CHANGES",
                            })
                            const given = input(status, viewer, {
                              kind,
                              clientReview,
                              settings,
                              callerCanSendToClient: send,
                              hasVersion,
                              ready,
                              guidedAction,
                            })
                            const result = nextStep(given)
                            const where = `${status} · ${relation} · ${clientReview} · c1=${c1} c2=${c2} t3=${t3} ext=${extended} every=${every} send=${send} v=${hasVersion} r=${ready} ${kind} → ${JSON.stringify(result)}`
                            const help = result.help ?? []
                            const texts = [result.line, ...help]

                            // ≤ ~80 characters per state line (help-tips GUIDELINE §3); the (?) text stays short too.
                            check(result.line.length > 0 && result.line.length <= 80, "line length", where)
                            check(help.every((h) => h.length > 0 && h.length <= 120), "help length", where)
                            // No email/chat syncing, no "admin" (relationship words only), no out-of-scope promises.
                            check(texts.every((t) => !FORBIDDEN.test(t)), "forbidden word", where)

                            // C2 never changes a line; extended permissions and "every round" only reach it through
                            // the server's callerCanSendToClient.
                            const flipped = nextStep({
                              ...given,
                              settings: {
                                ...settings,
                                moveOnClientChanges: !c2,
                                extendedEditorPermissions: !extended,
                                supervisorReviewEveryRound: !every,
                              },
                            })
                            check(JSON.stringify(flipped) === JSON.stringify(result), "C2/extended/every round changed the line", where)

                            // Switch-dependent explanations appear only with that switch on (or off) — PLAN-REVIEW #4, #5.
                            if (texts.includes(E1_HELP)) check(c1, "E1 help without C1", where)
                            if (texts.includes(V1_HELP)) check(c1, "V1 help without C1", where)
                            if (texts.includes(SUBMIT_AFTER_HELP)) check(!c1, "Submit-after help with C1 on", where)
                            if (texts.includes(T3_HELP)) check(t3, "T3 help without T3", where)
                            if (texts.includes(CONFIRM_AFTER_HELP)) {
                              check(status === A3 && !t3, "Confirm-after help outside A3 with T3 off", where)
                            }
                            if (texts.includes(V7_HELP)) {
                              check(status === A5 || (status === A6 && !t3), "V7 help outside A5/A6-without-T3", where)
                            }
                            // "…or when a new version is uploaded": V7 on the AWAITING mark, or C1 (V1) for a markless A5.
                            if (texts.includes(WITH_CLIENT_HELP)) {
                              check(status === A5 && (clientReview === "AWAITING" || (clientReview === null && c1)), "with-client help without V7 or C1", where)
                            }
                            // At A6 the next step is the upload, never Confirm fix done first (PLAN-REVIEW #5).
                            if (status === A6 || (t3 && status === A3)) check(!/Confirm fix done/.test(result.line), "Confirm fix done first", where)

                            // "Your turn" / "You may" only for someone with a move: the assignee or a board manager.
                            if (/^(Your turn|You may)/.test(result.line)) check(isAssignee || isManager, "your turn for a bystander", where)
                            if (/Your turn: upload/.test(result.line)) {
                              check(isAssignee, "upload asked of a non-assignee", where)
                              // A cut still processing is the one just uploaded: never ask for another.
                              check(!(kind === "MEDIA" && hasVersion && !ready), "upload asked while a cut is processing", where)
                            }
                            // The strip and the chip beside it agree: a board manager reads "Your turn" only where the
                            // chip says "with you" (whoseTurn → turnLabel). At the three decisions that takes the server's
                            // send answer, which is always true for a board manager (ReviewSendPolicy.ADMIN).
                            if (/^Your turn/.test(result.line) && !isAssignee && !([A2, A4, A7].includes(status) && send !== true)) {
                              const chip = turnLabel(whoseTurn(given), viewer, NAMES)
                              check(chip === "with you", `chip "${chip}" disagrees with Your turn`, where)
                            }
                            // Approve & send is offered only on the server's word.
                            if (/approve & send/i.test(result.line) && !result.line.startsWith("Applies to")) {
                              check(send === true, "approve & send without callerCanSendToClient", where)
                            }
                            if (result.line.startsWith("You may approve")) check(isAssignee && send === true, "you may approve", where)
                            // D11 only on Submitted for review with no version, for a manager, on a video task.
                            if (result.line === NO_VERSION_SEND_BACK) {
                              check(status === A2 && !hasVersion && isManager && kind === "MEDIA", "D11 line out of place", where)
                            }
                            checked++
                          }
    expect(failures).toEqual([])
    expect(checked).toBe(ALL_STATUSES.length * VIEWERS.length * MARKS.length * 32 * SENDS.length * 8)
  })
})

describe("guidedActionOf", () => {
  it("turns guidedActionsFor's pair into the one action the strip names", () => {
    expect(guidedActionOf({ start: true, submit: false })).toBe("start")
    expect(guidedActionOf({ start: false, submit: true })).toBe("submit")
    expect(guidedActionOf({ start: false, submit: false })).toBeNull()
    expect(guidedActionOf(null)).toBeNull()
  })
})

describe("limeAction — one lime per view (PLAN §2.5)", () => {
  const lime = (status: string, offered: LimeInput["offered"], isAssignee = true) => limeAction({ status, isAssignee, offered })

  it.each<[string, string, LimeInput["offered"], boolean, LimeAction | null]>([
    ["Start on Assigned", ASSIGNED, { start: true, upload: true }, true, "start"],
    ["Start on legacy Assigned", ASSIGNED_LEGACY, { start: true }, true, "start"],
    ["Submit on In progress", IN_PROGRESS, { submit: true, upload: true }, true, "submit"],
    ["Submit on Revision", REVISION, { submit: true }, true, "submit"],
    ["Submit is outline at Internal feedback fixed", A4, { submit: true }, true, null],
    ["Approve & send at Internal feedback fixed, Submit stays outline", A4, { submit: true, approveSend: true }, false, "approve-send"],
    ["Approve & send at Submitted for review, over Mark complete", A2, { approveSend: true, markComplete: true }, false, "approve-send"],
    ["Approve & send at Client feedback fixed", A7, { approveSend: true }, false, "approve-send"],
    ["Mark complete when Approve & send isn't offered", A2, { markComplete: true }, false, "mark-complete"],
    ["Mark complete after the client approved", A5, { markComplete: true }, false, "mark-complete"],
    ["Approve & send re-sends a dead link at Sent to client", A5, { approveSend: true }, false, "approve-send"],
    ["the client's approval beats re-sending a dead link", A5, { approveSend: true, markComplete: true }, false, "mark-complete"],
    ["document Approve (completes the task)", A4, { markComplete: true }, false, "mark-complete"],
    ["Upload for the editor at Fixing internal feedback", A3, { upload: true }, true, "upload"],
    ["Upload for the editor at Client requested changes", A6, { upload: true }, true, "upload"],
    ["Upload isn't lime for someone else", A3, { upload: true }, false, null],
    ["Upload isn't lime outside the fix rounds", A2, { upload: true }, true, null],
    ["Upload isn't lime in production", IN_PROGRESS, { upload: true }, true, null],
    ["Confirm fix done isn't lime before the fix is known to be up", A3, { upload: true, confirmFix: true }, true, "upload"],
    ["nothing offered", A2, {}, true, null],
    ["closed", COMPLETED, {}, false, null],
  ])("%s", (_name, status, offered, isAssignee, expected) => {
    expect(lime(status, offered, isAssignee)).toBe(expected)
  })

  it("no status → none", () => {
    expect(limeAction({ status: null, isAssignee: true, offered: { start: true } })).toBeNull()
  })

  it("CO-13: once the assignee's fix is up and finished, the lime moves from Upload to Confirm fix done", () => {
    const fixed = (status: string, offered: LimeInput["offered"], isAssignee = true) =>
      limeAction({ status, isAssignee, offered, fixUploaded: true })
    expect(fixed(A3, { upload: true, confirmFix: true })).toBe("confirm-fix")
    expect(fixed(A6, { upload: true, confirmFix: true })).toBe("confirm-fix")
    // Only the assignee's: a board manager may confirm too, but the fix round is the editor's (no lime for them).
    expect(fixed(A3, { upload: false, confirmFix: true }, false)).toBeNull()
    // Never outside the fix rounds, never a button that isn't there.
    expect(fixed(A4, { confirmFix: true })).toBeNull()
    expect(fixed(A3, { upload: true })).toBe("upload")
    // Not known (or not up): Upload stays the lime.
    expect(limeAction({ status: A3, isAssignee: true, offered: { upload: true, confirmFix: true }, fixUploaded: null })).toBe("upload")
    expect(limeAction({ status: A6, isAssignee: true, offered: { upload: true, confirmFix: true }, fixUploaded: false })).toBe("upload")
  })

  it("only ever picks a button that is offered, never Submit at Internal feedback fixed", () => {
    const keys = ["start", "submit", "approveSend", "markComplete", "upload", "confirmFix"] as const
    const fieldOf: Record<LimeAction, (typeof keys)[number]> = {
      start: "start",
      submit: "submit",
      "approve-send": "approveSend",
      "mark-complete": "markComplete",
      upload: "upload",
      "confirm-fix": "confirmFix",
    }
    for (const status of [...ALL_STATUSES, "HIDDEN"])
      for (let mask = 0; mask < 64; mask++)
        for (const isAssignee of [true, false])
          for (const fixUploaded of [true, false, null]) {
            const offered = Object.fromEntries(keys.map((k, i) => [k, (mask & (1 << i)) !== 0]))
            const result = limeAction({ status, isAssignee, offered, fixUploaded })
            if (result === null) continue
            expect(offered[fieldOf[result]]).toBe(true)
            if (status === A4) expect(result).not.toBe("submit")
            if (result === "upload") expect(isAssignee).toBe(true)
            if (result === "confirm-fix") {
              expect(isAssignee && fixUploaded === true && (status === A3 || status === A6)).toBe(true)
            }
          }
  })
})

describe("nextStep — CO-13: the fix is up with T3 off", () => {
  const CONFIRM_NOW = "Your turn: press Confirm fix done."

  it.each<[string, NextStepInput, NextStep]>([
    [
      "Fixing internal feedback · assignee · T3 off · fix up",
      input(A3, AS.assignee, { fixUploaded: true }),
      { line: CONFIRM_NOW, help: ["It marks the open notes resolved and moves the task to Internal feedback fixed."] },
    ],
    [
      "Client requested changes · assignee · T3 off · fix up (V7 didn't take it back)",
      input(A6, AS.assignee, { clientReview: null, fixUploaded: true }),
      { line: CONFIRM_NOW, help: ["It marks the open notes resolved and moves the task to Client feedback fixed."] },
    ],
    [
      "Fixing internal feedback · assignee · T3 off · fix not known",
      input(A3, AS.assignee, { fixUploaded: null }),
      { line: "Your turn: upload a new version, then press Confirm fix done." },
    ],
    [
      "Fixing internal feedback · assignee · T3 off · no newer version",
      input(A3, AS.assignee, { fixUploaded: false }),
      { line: "Your turn: upload a new version, then press Confirm fix done." },
    ],
    [
      "Fixing internal feedback · assignee · T3 off · the cut on screen still processing",
      input(A3, AS.assignee, { fixUploaded: true, ready: false }),
      { line: PROCESSING, help: [CONFIRM_AFTER_HELP] },
    ],
    [
      "Fixing internal feedback · assignee · T3 on: the cut moves the task itself, never Confirm fix done",
      input(A3, AS.assignee, { settings: T3_ON, fixUploaded: true }),
      { line: "Your turn: upload a new version with the fixes.", help: [T3_HELP] },
    ],
    [
      "Fixing internal feedback · assignee · T3 unknown: no claim",
      input(A3, AS.assignee, { settings: null, fixUploaded: true }),
      { line: "Your turn: upload a new version with the fixes." },
    ],
    [
      "Client requested changes · assignee · T3 off · processing",
      input(A6, AS.assignee, { clientReview: "CHANGES", fixUploaded: true, ready: false }),
      { line: PROCESSING, help: [V7_HELP] },
    ],
    // While the client holds a mark, a cut finished since would have moved the task (V7): a "newer" head here is the cut
    // the client saw (older notes left open), never the fix — upload, and V7 takes it back.
    [
      "Client requested changes · assignee · T3 off · client mark CHANGES: no Confirm fix done claim",
      input(A6, AS.assignee, { clientReview: "CHANGES", fixUploaded: true }),
      { line: "Your turn: upload a new version with the fixes.", help: [V7_HELP] },
    ],
    [
      "Client requested changes · assignee · T3 off · client mark AWAITING: no Confirm fix done claim",
      input(A6, AS.assignee, { clientReview: "AWAITING", fixUploaded: true }),
      { line: "Your turn: upload a new version with the fixes.", help: [V7_HELP] },
    ],
    [
      "Fixing internal feedback · manager: still the editor's turn",
      input(A3, AS.manager, { fixUploaded: true }),
      { line: "With Lan for fixes." },
    ],
  ])("%s", (_name, given, expected) => {
    expect(nextStep(given)).toEqual(expected)
  })
})

describe("fixUploadedFrom — CO-13, the Confirm fix done dialog's fact", () => {
  const count = (order: number, open: number | null) => ({ order, open })

  it.each<[string, { order: number; open: number | null }[], number | null | undefined, boolean | null]>([
    ["V1 holds notes, V2 is finished: up", [count(1, 3), count(2, 0)], 2, true],
    ["V2 holds notes too: not up", [count(1, 3), count(2, 1)], 2, false],
    ["only V1, holding notes: not up", [count(1, 2)], 1, false],
    ["a newer finished head than any count: up", [count(1, 2)], 3, true],
    ["no open note anywhere: unknown", [count(1, 0), count(2, 0)], 2, null],
    ["a count that couldn't be read: unknown", [count(1, 3), count(2, null)], 2, null],
    ["no finished version: unknown", [count(1, 3)], null, null],
    ["nothing read: unknown", [], 2, null],
  ])("%s", (_name, counts, newest, expected) => {
    expect(fixUploadedFrom(counts, newest)).toBe(expected)
  })
})

describe("submitNoteShown — B4r, the note of the latest submission", () => {
  it.each<[string, Parameters<typeof submitNoteShown>[0], boolean]>([
    ["Submitted for review with a note", { status: A2, submitNote: "Music is a placeholder" }, true],
    ["Internal feedback fixed with a note", { status: A4, submitNote: "Fixed the logo" }, true],
    ["Client feedback fixed with a note", { status: A7, submitNote: "Louder voice" }, true],
    ["a blank note", { status: A2, submitNote: "   " }, false],
    ["no note (the latest submission had none)", { status: A2, submitNote: null }, false],
    ["a server before V101 (no field)", { status: A2, submitNote: undefined }, false],
    ["Fixing internal feedback (not waiting for a decision)", { status: A3, submitNote: "x" }, false],
    ["Sent to client", { status: A5, submitNote: "x" }, false],
    ["In progress", { status: IN_PROGRESS, submitNote: "x" }, false],
    ["Completed", { status: COMPLETED, submitNote: "x" }, false],
    ["archived", { status: A2, isArchived: true, submitNote: "x" }, false],
    ["no status", { status: null, submitNote: "x" }, false],
  ])("%s → %s", (_name, given, expected) => {
    expect(submitNoteShown(given)).toBe(expected)
  })
})

describe("deliveryLinkShown — D11 / PLAN-REVIEW #1", () => {
  it.each<[string, Parameters<typeof deliveryLinkShown>[0], boolean]>([
    ["A2, no version, https", { status: A2, hasVersion: false, productLink: "https://drive.example.com/file" }, true],
    ["A2, no version, http", { status: A2, hasVersion: false, productLink: "http://example.com/cut" }, true],
    ["A2, no version, surrounding spaces", { status: A2, hasVersion: false, productLink: "  https://example.com/a  " }, true],
    ["A2 with a version", { status: A2, hasVersion: true, productLink: "https://example.com/cut" }, false],
    ["not A2 (A4)", { status: A4, hasVersion: false, productLink: "https://example.com/cut" }, false],
    ["not A2 (Sent to client: the link is the client review link)", { status: A5, hasVersion: false, productLink: "https://example.com/r/abc" }, false],
    ["no link", { status: A2, hasVersion: false, productLink: null }, false],
    ["empty link", { status: A2, hasVersion: false, productLink: "" }, false],
    ["not a URL", { status: A2, hasVersion: false, productLink: "drive folder" }, false],
    ["javascript:", { status: A2, hasVersion: false, productLink: "javascript:alert(1)" }, false],
    ["ftp:", { status: A2, hasVersion: false, productLink: "ftp://example.com/cut" }, false],
  ])("%s → %s", (_name, given, expected) => {
    expect(deliveryLinkShown(given)).toBe(expected)
  })
})

describe("no permission is computed here (owner decision D1)", () => {
  const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8")

  it.each(["./next-step.ts", "./task-turn.ts"])("%s takes permissions as inputs only", (file) => {
    // Code only: the doc comments may name the helpers a caller uses.
    const text = source(file)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
    const imports = text.split("\n").filter((line) => line.startsWith("import") || line.includes(" from "))
    // No access helpers, hooks or React: every "may" arrives from the caller (can* flags, the server's answers).
    for (const line of imports) expect(line).not.toMatch(/@\/lib\/access|@\/lib\/hooks|from "react"/)
    // No role → capability table: role names never appear as values.
    expect(text).not.toMatch(/["'](OWNER|ADMIN|SUPERVISOR|EDITOR|MEMBER)["']/)
    expect(text).not.toMatch(/isWorkspaceAdmin\s*\(|canManageWorkspace\s*\(\s*[a-z]/)
    // No exported "may / can" helper another screen could gate a button on (the turn's switch reading stays private).
    expect(text).not.toMatch(/export\s+(?:async\s+)?(?:function|const|let)\s+\w*(?:[Cc]an|[Mm]ay)[A-Z]\w*/)
  })
})
