import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api/client"
import {
  approveSendFailure,
  approveSendTarget,
  clientLinkFailure,
  guidedReviewAction,
  parentAdvanceNotice,
  selfApprovalBlocked,
} from "@/lib/review-send"

const apiError = (code: number, status = 409) => new ApiError(status, "Thông báo tiếng Việt", code)

describe("parentAdvanceNotice", () => {
  it("says the whole parent went to the client on SENT", () => {
    expect(parentAdvanceNotice("SENT")).toMatchObject({ type: "success", title: "All outputs approved — sent to the client" })
  })

  it("asks for someone who can send on NEEDS_SENDER", () => {
    const notice = parentAdvanceNotice("NEEDS_SENDER")
    expect(notice?.title).toBe("All outputs approved")
    expect(notice?.description).toBe("Someone who can send to the client needs to press Approve & send.")
  })

  it("points to the status history on SKIPPED", () => {
    const notice = parentAdvanceNotice("SKIPPED")
    expect(notice?.title).toBe("Approved")
    expect(notice?.description).toBe("Automatic send was skipped — see the status history.")
  })

  it("adds nothing while outputs are pending or when the rule didn't apply", () => {
    expect(parentAdvanceNotice("OUTPUTS_PENDING")).toBeNull()
    expect(parentAdvanceNotice(null)).toBeNull()
    expect(parentAdvanceNotice(undefined)).toBeNull()
  })
})

describe("approveSendFailure", () => {
  it("offers a reload when a newer version arrived (1565)", () => {
    expect(approveSendFailure(apiError(1565))).toEqual({
      message: "A newer version arrived — reload to review it.",
      offerReload: true,
      reloadTask: false,
    })
  })

  it("re-reads the task when someone else already sent it (1560)", () => {
    const failure = approveSendFailure(apiError(1560))
    expect(failure.reloadTask).toBe(true)
    expect(failure.offerReload).toBe(false)
    expect(failure.message).toMatch(/just sent to the client/)
  })

  it("explains there is nothing finished to send (1562)", () => {
    expect(approveSendFailure(apiError(1562)).message).toMatch(/no finished video/)
  })

  it("never shows the backend's Vietnamese message", () => {
    for (const code of [1560, 1562, 1565, 1999]) {
      expect(approveSendFailure(apiError(code)).message).not.toMatch(/[À-ỹ]/)
    }
    expect(approveSendFailure(new Error("network")).message).toBe("Couldn't send this video to the client.")
  })
})

describe("clientLinkFailure", () => {
  it("marks a gone link so Approve & send can re-send (1564)", () => {
    const failure = clientLinkFailure(apiError(1564))
    expect(failure.linkGone).toBe(true)
    expect(failure.message).toMatch(/Approve & send/)
  })

  it("explains a task that was never sent (1561)", () => {
    const failure = clientLinkFailure(apiError(1561))
    expect(failure.linkGone).toBe(false)
    expect(failure.message).toMatch(/hasn't been sent to the client yet/)
  })

  it("explains the task-bound client link (1563)", () => {
    expect(clientLinkFailure(apiError(1563)).message).toMatch(/only be recreated with Approve & send/)
  })

  it("says the link stays with the folder's Owners and Supervisors when its permissions say so (1402)", () => {
    expect(clientLinkFailure(apiError(1402, 403)).message).toMatch(/stays with an Owner or Supervisor/)
  })

  it("falls back to English for anything else", () => {
    expect(clientLinkFailure(apiError(1999)).message).toBe("Couldn't get the client link.")
  })
})

describe("selfApprovalBlocked", () => {
  it("blocks the task's own editor without Extended editor permissions", () => {
    expect(selfApprovalBlocked(true, false)).toBe(true)
  })

  it("lets the editor approve when they may send to the client", () => {
    expect(selfApprovalBlocked(true, true)).toBe(false)
  })

  it("never blocks someone who isn't the task's editor", () => {
    expect(selfApprovalBlocked(false, false)).toBe(false)
    expect(selfApprovalBlocked(false, true)).toBe(false)
  })
})

describe("guidedReviewAction", () => {
  const base = { isAssignee: true, canManage: true, ready: true }

  it("offers Start to the editor of an Assigned task", () => {
    expect(guidedReviewAction({ ...base, status: "Nhận task" })).toBe("start")
    expect(guidedReviewAction({ ...base, status: "Đã nhận task" })).toBe("start")
  })

  it("doesn't offer Start to anyone else", () => {
    expect(guidedReviewAction({ ...base, isAssignee: false, status: "Nhận task" })).toBeNull()
  })

  it("offers Submit for review from In progress and Revision once a cut is ready", () => {
    expect(guidedReviewAction({ ...base, status: "Đang thực hiện" })).toBe("submit")
    expect(guidedReviewAction({ ...base, isAssignee: false, status: "Revision" })).toBe("submit")
  })

  it("waits for a ready cut", () => {
    expect(guidedReviewAction({ ...base, ready: false, status: "Đang thực hiện" })).toBeNull()
  })

  it("waits for a new upload when the client asked for changes", () => {
    expect(guidedReviewAction({ ...base, clientWantsChanges: true, status: "Revision" })).toBeNull()
  })

  it("never offers a guided move from Overdue, the review statuses or closed tasks", () => {
    for (const status of [
      "Quá hạn",
      "Đã nộp video (nội bộ)",
      "Đang sửa feedback (nội bộ)",
      "Đã gửi video (khách)",
      "Hoàn tất",
      "Đã huỷ",
    ]) {
      expect(guidedReviewAction({ ...base, status })).toBeNull()
    }
    expect(guidedReviewAction({ ...base, status: null })).toBeNull()
  })

  it("needs the editor or an admin to submit", () => {
    expect(guidedReviewAction({ ...base, isAssignee: false, canManage: false, status: "Đang thực hiện" })).toBeNull()
  })
})

describe("approveSendTarget", () => {
  it("sends the latest cut when it is the one on screen", () => {
    expect(approveSendTarget({ viewVersionId: null, readyVersionId: "v3", headVersionId: "v3" })).toEqual({
      versionId: "v3",
      olderOnScreen: false,
    })
  })

  it("vouches for the older cut on screen, so the server can refuse a head nobody looked at", () => {
    expect(approveSendTarget({ viewVersionId: "v2", readyVersionId: "v3", headVersionId: "v3" })).toEqual({
      versionId: "v2",
      olderOnScreen: true,
    })
  })

  it("treats watching the head while a newer upload processes as the latest", () => {
    expect(approveSendTarget({ viewVersionId: "v3", readyVersionId: null, headVersionId: "v3" })).toEqual({
      versionId: "v3",
      olderOnScreen: false,
    })
    expect(approveSendTarget({ viewVersionId: "v2", readyVersionId: null, headVersionId: "v3" }).olderOnScreen).toBe(true)
  })

  it("falls back to the head while the newest upload processes and nothing is picked", () => {
    expect(approveSendTarget({ viewVersionId: null, readyVersionId: null, headVersionId: "v3" })).toEqual({
      versionId: "v3",
      olderOnScreen: false,
    })
  })

  it("uses the ready upload when the asset carries no head (older server)", () => {
    expect(approveSendTarget({ viewVersionId: null, readyVersionId: "v1", headVersionId: undefined })).toEqual({
      versionId: "v1",
      olderOnScreen: false,
    })
    expect(approveSendTarget({ viewVersionId: null, readyVersionId: null, headVersionId: null })).toEqual({
      versionId: null,
      olderOnScreen: false,
    })
  })
})
