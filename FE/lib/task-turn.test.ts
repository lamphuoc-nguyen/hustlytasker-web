import { describe, expect, it } from "vitest"
import { TASK_STATUSES, type WorkspaceSettingsResponse } from "@/lib/api/types"
import {
  ASSIGNED_LEGACY,
  CANCELLED_LEGACY,
  clientMarkOf,
  turnLabel,
  whoseTurn,
  type TurnActor,
  type TurnInput,
  type TurnNames,
  type TurnSettings,
} from "@/lib/task-turn"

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

/** 13 statuses + the 2 legacy spellings (TaskStatusCatalog.VALID). */
const ALL_STATUSES = [...TASK_STATUSES, ASSIGNED_LEGACY, CANCELLED_LEGACY]

const EDITOR = "ed-1"
const MANAGER = "mgr-1"
const OTHER = "other-1"
const NAMES = { assignee: "Lan", manager: "Minh" }

const OFF: TurnSettings = {
  moveToReviewWhenReady: false,
  moveOnClientChanges: false,
  autoSubmitRevisedVersions: false,
  extendedEditorPermissions: false,
  supervisorReviewEveryRound: false,
}

const task = (status: string, extra: Partial<TurnInput> = {}): TurnInput => ({
  status,
  assigneeId: EDITOR,
  managerId: MANAGER,
  clientReview: null,
  settings: OFF,
  ...extra,
})

const actorOf = (input: TurnInput) => whoseTurn(input).actor

describe("whoseTurn — the status table (TaskStatusCatalog + lib/task-transition-rules.ts, PLAN-REVIEW #6)", () => {
  const cases: [string, string, TurnActor][] = [
    ["Waiting to assign — picking an editor is a manager's move", WAITING, "manager"],
    ["Assigned — Start is the editor's (TaskTransitionGuard.NOT_STARTED)", ASSIGNED, "assignee"],
    ["legacy Assigned spelling reads like Assigned", ASSIGNED_LEGACY, "assignee"],
    ["In progress", IN_PROGRESS, "assignee"],
    ["Revision — TaskStatusCatalog.WAITING_ON_EDITOR", REVISION, "assignee"],
    ["Overdue — TASK_OVERDUE_MANAGER_DECIDES (TaskTransitionGuard :151)", OVERDUE, "manager"],
    ["Submitted for review, extended permissions off", A2, "manager"],
    ["Fixing internal feedback — the fix is the editor's", A3, "assignee"],
    ["Internal feedback fixed, extended permissions off", A4, "manager"],
    ["Sent to client, no mark", A5, "client"],
    ["Client requested changes — the fix is the editor's", A6, "assignee"],
    ["Client feedback fixed, extended permissions off", A7, "manager"],
    ["Completed", COMPLETED, "nobody"],
    ["Cancelled", CANCELLED, "nobody"],
    ["legacy Cancelled spelling (TaskStatusCatalog.CANCELLED_LEGACY)", CANCELLED_LEGACY, "nobody"],
  ]

  it.each(cases)("%s", (_name, status, actor) => {
    expect(actorOf(task(status))).toBe(actor)
  })

  it("covers every status the server recognizes", () => {
    expect(new Set(cases.map(([, status]) => status))).toEqual(new Set(ALL_STATUSES))
  })

  it("a status nobody recognizes is unknown, never a guess", () => {
    expect(actorOf(task("HIDDEN"))).toBe("unknown")
    expect(actorOf(task(""))).toBe("unknown")
    expect(actorOf({ status: null, assigneeId: EDITOR })).toBe("unknown")
  })

  it("an archived task is nobody's (isClosedTask)", () => {
    expect(actorOf(task(IN_PROGRESS, { isArchived: true }))).toBe("nobody")
    expect(actorOf(task(A2, { isArchived: true }))).toBe("nobody")
  })

  it.each([ASSIGNED, ASSIGNED_LEGACY, IN_PROGRESS, REVISION, A3, A6])(
    "%s with nobody on the task (R4) goes to the manager",
    (status) => {
      expect(actorOf(task(status, { assigneeId: null }))).toBe("manager")
    }
  )
})

describe("whoseTurn — Sent to client follows the client's mark (Table B)", () => {
  it.each<[string | null, TurnActor]>([
    [null, "client"],
    ["AWAITING", "client"],
    // Approve: stays at A5 with APPROVED "until an admin marks it Completed" (REASON_V8).
    ["APPROVED", "manager"],
    // C2 off: the request is marked, the status stays — the fix is a new cut (V7).
    ["CHANGES", "assignee"],
    ["SOMETHING_NEW", "unknown"],
  ])("task view clientReview %s → %s", (clientReview, actor) => {
    expect(actorOf(task(A5, { clientReview }))).toBe(actor)
  })

  it("CHANGES with nobody on the task goes to the manager", () => {
    expect(actorOf(task(A5, { clientReview: "CHANGES", assigneeId: null }))).toBe("manager")
  })

  it("list items: unknown until B1 sends clientApproved", () => {
    const list = (extra: Partial<TurnInput>) => task(A5, { clientReview: undefined, ...extra })
    expect(actorOf(list({ clientChangesOpen: false }))).toBe("unknown")
    expect(actorOf(list({}))).toBe("unknown")
    expect(actorOf(list({ clientChangesOpen: true }))).toBe("assignee")
    expect(actorOf(list({ clientChangesOpen: false, clientApproved: true }))).toBe("manager")
    expect(actorOf(list({ clientChangesOpen: false, clientApproved: false }))).toBe("client")
  })

  it("the client's mark doesn't move anyone else's turn", () => {
    for (const clientReview of [null, "AWAITING", "CHANGES", "APPROVED"]) {
      expect(actorOf(task(A6, { clientReview }))).toBe("assignee")
      expect(actorOf(task(REVISION, { clientReview }))).toBe("assignee")
    }
  })
})

describe("whoseTurn — review decisions follow the send switches (ReviewSendPolicy, PLAN-REVIEW #6)", () => {
  const ext = (extra: TurnSettings): TurnSettings => ({ ...OFF, extendedEditorPermissions: true, ...extra })

  it.each([A2, A4, A7])("%s: extended permissions off → the manager", (status) => {
    expect(whoseTurn(task(status))).toMatchObject({ actor: "manager", youAllowed: false })
  })

  it.each([A2, A4, A7])("%s: extended permissions on and the viewer unresolved → in review", (status) => {
    expect(actorOf(task(status, { settings: ext({}) }))).toBe("reviewers")
  })

  it("Client feedback fixed with supervisor review every round: the editor can't send, so the manager", () => {
    expect(actorOf(task(A7, { settings: ext({ supervisorReviewEveryRound: true }) }))).toBe("manager")
  })

  it.each([A2, A4])(
    "%s with supervisor review every round depends on the task's history → still in review",
    (status) => {
      expect(actorOf(task(status, { settings: ext({ supervisorReviewEveryRound: true }) }))).toBe("reviewers")
    }
  )

  it("the server's answer for the viewer resolves it: the manager, and 'you' only when they may send", () => {
    expect(whoseTurn(task(A2, { settings: ext({}), callerCanSendToClient: true }))).toMatchObject({
      actor: "manager",
      youAllowed: true,
    })
    expect(whoseTurn(task(A2, { settings: ext({}), callerCanSendToClient: false }))).toMatchObject({
      actor: "manager",
      youAllowed: false,
    })
  })

  it("switches unknown: unknown unless the server answered for the viewer", () => {
    expect(actorOf(task(A2, { settings: null }))).toBe("unknown")
    expect(actorOf(task(A4, { settings: undefined }))).toBe("unknown")
    expect(whoseTurn(task(A7, { settings: null, callerCanSendToClient: true }))).toMatchObject({
      actor: "manager",
      youAllowed: true,
    })
  })

  it("takes the board's settings response as it comes from getWorkspaceSettings", () => {
    const response: WorkspaceSettingsResponse = {
      ...(OFF as Record<string, unknown>),
      extendedEditorPermissions: true,
    } as WorkspaceSettingsResponse
    expect(actorOf(task(A2, { settings: response }))).toBe("reviewers")
  })

  it("the switches only pick the turn words: 'you' still needs the server's answer, whatever they say", () => {
    // Extended permissions on, every round off: the editor may well send — but without callerCanSendToClient nobody,
    // not even the task's Manager, reads "with you" (owner decision D1: permission facts are inputs).
    for (const status of [A2, A4, A7]) {
      const turn = whoseTurn(task(status, { settings: ext({}) }))
      expect(turn.youAllowed).toBe(false)
      expect(turnLabel(turn, { userId: EDITOR }, NAMES)).toBe("in review")
      expect(turnLabel(turn, { userId: MANAGER }, NAMES)).toBe("in review")
    }
  })

  it("the send switches change nothing outside the three decision statuses", () => {
    for (const status of ALL_STATUSES.filter((s) => s !== A2 && s !== A4 && s !== A7)) {
      const base = actorOf(task(status))
      expect(actorOf(task(status, { settings: ext({ supervisorReviewEveryRound: true }) }))).toBe(base)
      expect(actorOf(task(status, { settings: null }))).toBe(base)
    }
  })
})

describe("clientMarkOf", () => {
  it("reads the task view's mark, then the list's flags", () => {
    expect(clientMarkOf({ clientReview: null })).toBe("none")
    expect(clientMarkOf({ clientReview: "AWAITING" })).toBe("awaiting")
    expect(clientMarkOf({ clientReview: "CHANGES" })).toBe("changes")
    expect(clientMarkOf({ clientReview: "APPROVED" })).toBe("approved")
    expect(clientMarkOf({ clientReview: "X" })).toBe("unknown")
    expect(clientMarkOf({ clientChangesOpen: true })).toBe("changes")
    expect(clientMarkOf({ clientChangesOpen: false })).toBe("unknown")
    expect(clientMarkOf({ clientApproved: true })).toBe("approved")
    expect(clientMarkOf({ clientChangesOpen: false, clientApproved: false })).toBe("awaiting")
  })
})

describe("turnLabel — relationship words (PLAN §2.7)", () => {
  const label = (input: TurnInput, viewer: string | null, names: TurnNames = NAMES) =>
    turnLabel(whoseTurn(input), { userId: viewer }, names)

  it("the assignee's turn: 'with you' for them, their name for everyone else", () => {
    expect(label(task(A6), EDITOR)).toBe("with you")
    expect(label(task(A6), MANAGER)).toBe("with Lan")
    expect(label(task(A6), OTHER)).toBe("with Lan")
    expect(label(task(A6), null)).toBe("with Lan")
  })

  it("a name that isn't loaded yet leaves the turn out", () => {
    expect(label(task(A6), OTHER, {})).toBeNull()
    expect(label(task(OVERDUE), OTHER, {})).toBeNull()
  })

  it("the manager's turn: their name, 'with you' for them, 'with a manager' when the task has none", () => {
    expect(label(task(OVERDUE), OTHER)).toBe("with Minh")
    expect(label(task(OVERDUE), MANAGER)).toBe("with you")
    expect(label(task(OVERDUE, { managerId: null }), OTHER)).toBe("with a manager")
    expect(label(task(WAITING, { assigneeId: null, managerId: undefined }), OTHER)).toBe("with a manager")
  })

  it("decisions: never 'you' unless the server said the viewer may send", () => {
    expect(label(task(A2), MANAGER)).toBe("with Minh")
    expect(label(task(A2, { callerCanSendToClient: true }), MANAGER)).toBe("with you")
    expect(label(task(A2, { callerCanSendToClient: false }), MANAGER)).toBe("with Minh")
    // The editor with send rights still reads the Manager's name — the strip says they may send.
    expect(label(task(A2, { callerCanSendToClient: true }), EDITOR)).toBe("with Minh")
  })

  it("the client, several reviewers, nobody", () => {
    expect(label(task(A5, { clientReview: "AWAITING" }), EDITOR)).toBe("with the client")
    expect(label(task(A2, { settings: { ...OFF, extendedEditorPermissions: true } }), EDITOR)).toBe("in review")
    expect(label(task(COMPLETED), EDITOR)).toBeNull()
    expect(label(task("HIDDEN"), EDITOR)).toBeNull()
    expect(label(task(A2, { settings: null }), MANAGER)).toBeNull()
  })

  it("matches WP1.B's examples", () => {
    expect(label(task(A6), EDITOR)).toBe("with you")
    expect(label(task(A6), MANAGER)).toBe("with Lan")
    expect(label(task(A7), OTHER)).toBe("with Minh")
  })
})

describe("whoseTurn × turnLabel — every combination (13 statuses + 2 legacy × viewer × mark × switches × send)", () => {
  const VIEWERS = [EDITOR, MANAGER, OTHER, null]
  const MARKS: (string | null)[] = [null, "AWAITING", "CHANGES", "APPROVED"]
  const BOOLS = [true, false]
  const SENDS: (boolean | undefined)[] = [true, false, undefined]
  const ACTORS: TurnActor[] = ["assignee", "manager", "client", "reviewers", "nobody", "unknown"]

  it("always answers one actor, says 'you' only where it may, and never names an unknown or closed turn", () => {
    let checked = 0
    for (const status of ALL_STATUSES)
      for (const clientReview of MARKS)
        for (const c1 of BOOLS)
          for (const c2 of BOOLS)
            for (const t3 of BOOLS)
              for (const extended of BOOLS)
                for (const every of BOOLS)
                  for (const send of SENDS) {
                    const input = task(status, {
                      clientReview,
                      callerCanSendToClient: send,
                      settings: {
                        moveToReviewWhenReady: c1,
                        moveOnClientChanges: c2,
                        autoSubmitRevisedVersions: t3,
                        extendedEditorPermissions: extended,
                        supervisorReviewEveryRound: every,
                      },
                    })
                    const turn = whoseTurn(input)
                    expect(ACTORS).toContain(turn.actor)
                    // C1, C2 and T3 never change whose turn it is: the status and the mark already carry their effect.
                    const flipped = whoseTurn({
                      ...input,
                      settings: { ...input.settings, moveToReviewWhenReady: !c1, moveOnClientChanges: !c2, autoSubmitRevisedVersions: !t3 },
                    })
                    expect(flipped.actor).toBe(turn.actor)
                    for (const viewer of VIEWERS) {
                      const text = turnLabel(turn, { userId: viewer }, NAMES)
                      if ([A2, A4, A7].includes(status) && send !== true) expect(text).not.toBe("with you")
                      if (turn.actor === "nobody" || turn.actor === "unknown") expect(text).toBeNull()
                      if (text === "with you") expect([EDITOR, MANAGER]).toContain(viewer)
                      if (text !== null) expect(text).toMatch(/^(with (you|Lan|Minh|the client|a manager)|in review)$/)
                    }
                    checked++
                  }
    expect(checked).toBe(ALL_STATUSES.length * MARKS.length * 32 * SENDS.length)
  })
})
