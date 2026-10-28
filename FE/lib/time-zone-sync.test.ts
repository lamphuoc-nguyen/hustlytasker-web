import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { updateMyTimeZone } from "@/lib/api"
import type { UserResponse } from "@/lib/api"
import {
  isTimeZoneManual,
  resetTimeZoneSyncForTests,
  setTimeZoneManual,
  syncTimeZoneOnce,
  timeZoneOptions,
  timeZoneToSync,
} from "@/lib/time-zone-sync"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  updateMyTimeZone: vi.fn(),
}))

function user(over: Partial<UserResponse> = {}): UserResponse {
  return {
    id: "u-1",
    username: "lan",
    email: "lan@example.com",
    role: "USER",
    avatarUrl: "",
    displayName: "Lan",
    emailVerified: true,
    nickname: "Lanny",
    phoneNumber: "0900",
    paymentBankName: null,
    paymentAccountNum: null,
    paymentQrUrl: null,
    impersonator: null,
    timeZone: null,
    ...over,
  }
}

beforeEach(() => {
  resetTimeZoneSyncForTests()
  localStorage.clear()
  vi.mocked(updateMyTimeZone).mockImplementation(async ({ timeZone }) => ({
    code: 200,
    message: "ok",
    data: user({ timeZone }),
  }))
})

afterEach(() => {
  vi.mocked(updateMyTimeZone).mockReset()
})

describe("timeZoneToSync", () => {
  it("sends the browser's zone when the account has none or another one", () => {
    expect(timeZoneToSync(user({ timeZone: null }), "Europe/London")).toBe("Europe/London")
    expect(timeZoneToSync(user({ timeZone: "Asia/Ho_Chi_Minh" }), "Europe/London")).toBe("Europe/London")
  })

  it("sends nothing when it already matches (aliases included)", () => {
    expect(timeZoneToSync(user({ timeZone: "Europe/London" }), "Europe/London")).toBeNull()
    expect(timeZoneToSync(user({ timeZone: "Asia/Ho_Chi_Minh" }), "Asia/Saigon")).toBeNull()
  })

  it("leaves an API before V103 alone (no timeZone field at all)", () => {
    const old = user()
    delete (old as Partial<UserResponse>).timeZone
    expect(timeZoneToSync(old, "Europe/London")).toBeNull()
  })

  it("never writes an impersonated account's zone from the admin's browser", () => {
    expect(timeZoneToSync(user({ impersonator: { id: "a", username: "admin", displayName: null } }), "Europe/London")).toBeNull()
  })

  it("leaves a zone picked by hand alone", () => {
    setTimeZoneManual("u-1", true)
    expect(isTimeZoneManual("u-1")).toBe(true)
    expect(timeZoneToSync(user({ timeZone: "Asia/Tokyo" }), "Europe/London")).toBeNull()
    setTimeZoneManual("u-1", false)
    expect(timeZoneToSync(user({ timeZone: "Asia/Tokyo" }), "Europe/London")).toBe("Europe/London")
  })
})

describe("syncTimeZoneOnce", () => {
  it("PATCHes only the zone, once per session", async () => {
    const updated = await syncTimeZoneOnce(user({ timeZone: "Asia/Ho_Chi_Minh" }), "Europe/London")
    expect(updated?.timeZone).toBe("Europe/London")
    expect(updateMyTimeZone).toHaveBeenCalledTimes(1)
    expect(updateMyTimeZone).toHaveBeenCalledWith({ timeZone: "Europe/London" })

    // The account re-renders (or another tab's answer arrives): nothing is sent again this session.
    expect(await syncTimeZoneOnce(user({ timeZone: "Asia/Ho_Chi_Minh" }), "Europe/London")).toBeNull()
    expect(updateMyTimeZone).toHaveBeenCalledTimes(1)
  })

  it("sends nothing when the zones already match", async () => {
    expect(await syncTimeZoneOnce(user({ timeZone: "Europe/London" }), "Europe/London")).toBeNull()
    expect(updateMyTimeZone).not.toHaveBeenCalled()
  })

  it("swallows a failure — nothing on screen depends on it", async () => {
    vi.mocked(updateMyTimeZone).mockRejectedValue(new Error("offline"))
    expect(await syncTimeZoneOnce(user(), "Europe/London")).toBeNull()
  })
})

describe("updateMyTimeZone's body", () => {
  it("names only timeZone, so the server keeps the nickname and phone (contract §4)", async () => {
    const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api")
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: 200, message: "ok", data: user({ timeZone: "Europe/London" }) }), { status: 200 })
    )
    vi.stubGlobal("fetch", fetchMock)
    try {
      await actual.updateMyTimeZone({ timeZone: "Europe/London", nickname: "x" } as unknown as { timeZone: string })
      const init = fetchMock.mock.calls[0][1] as RequestInit
      expect(init.method).toBe("PATCH")
      expect(JSON.parse(String(init.body))).toEqual({ timeZone: "Europe/London" })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe("timeZoneOptions", () => {
  it("lists the browser's zones, adding the saved one when the browser names it differently", () => {
    const zones = timeZoneOptions(["Asia/Ho_Chi_Minh", "Mars/Olympus"])
    expect(zones).toContain("Europe/London")
    expect(zones).not.toContain("Mars/Olympus")
    // Present once, under whichever name this browser uses.
    expect(zones.filter((z) => z === "Asia/Ho_Chi_Minh" || z === "Asia/Saigon")).toHaveLength(1)
    expect(zones).toEqual([...zones].sort((a, b) => a.localeCompare(b)))
  })
})
