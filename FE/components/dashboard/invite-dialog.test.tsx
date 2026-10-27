import { describe, expect, it } from "vitest"

import { ApiError } from "@/lib/api/client"

import { inviteErrorMessage } from "./invite-dialog"

/**
 * QA S6 (BUG-S6-003) — why an invite was refused.
 *
 * <p>The server tells these apart already (`WorkspaceInvitationServiceImpl`): 1001 no such account, 1110 already in
 * this folder, 1115 a client of the agency, 429 the invite rate limit. All four reached the dialog as one sentence,
 * so a typo and a duplicate read identically — and because the identifier is normalised server-side
 * (`trim().toLowerCase()`), "TESTEDITOR2" and "  testeditor2  " resolve to the same person: what looked like a
 * case or whitespace bug was this message.
 */
describe("inviteErrorMessage", () => {
  const codes = (code: number) => new ApiError(400, "Yêu cầu không hợp lệ", code)

  it("names the reason the server gave", () => {
    expect(inviteErrorMessage(codes(1001), "gpt-qa-nobody")).toMatch(/No account matches “gpt-qa-nobody”/)
    expect(inviteErrorMessage(codes(1110), "testeditor")).toMatch(/testeditor is already in this folder/)
    expect(inviteErrorMessage(codes(1115), "a-client")).toMatch(/is a client of this agency/)
    expect(inviteErrorMessage(codes(429), "testforeign")).toMatch(/Too many invites in a short time/)
  })

  it("tells the four cases apart", () => {
    const said = [1001, 1110, 1115, 429].map((c) => inviteErrorMessage(codes(c), "someone"))
    expect(new Set(said).size).toBe(4)
  })

  it("falls back to English — never the server's Vietnamese — for anything else", () => {
    const message = inviteErrorMessage(codes(9999), "someone")
    expect(message).toBe("Couldn't send the invite. Please try again.")
    expect(message).not.toMatch(/Yêu cầu/)
  })
})
