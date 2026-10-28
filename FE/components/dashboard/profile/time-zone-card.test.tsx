import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { updateMyTimeZone } from "@/lib/api"
import type { UserResponse } from "@/lib/api"
import { isTimeZoneManual, setTimeZoneManual } from "@/lib/time-zone-sync"
import TimeZoneCard from "./time-zone-card"

const account = { user: null as UserResponse | null }

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  updateMyTimeZone: vi.fn(),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: account.user, loading: false, error: null, unauthorized: false }),
  publishCurrentUser: vi.fn(),
}))

function user(timeZone: string | null): UserResponse {
  return {
    id: "u-1",
    username: "lan",
    email: "lan@example.com",
    role: "USER",
    avatarUrl: "",
    displayName: "Lan",
    emailVerified: true,
    nickname: null,
    phoneNumber: null,
    paymentBankName: null,
    paymentAccountNum: null,
    paymentQrUrl: null,
    impersonator: null,
    timeZone,
  }
}

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/London")
  localStorage.clear()
  vi.mocked(updateMyTimeZone).mockImplementation(async ({ timeZone }) => ({ code: 200, message: "ok", data: user(timeZone) }))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.mocked(updateMyTimeZone).mockReset()
})

describe("TimeZoneCard", () => {
  it("follows the browser by default and says what is saved", () => {
    account.user = user("Europe/London")
    render(<TimeZoneCard />)
    const select = screen.getByLabelText("Your time zone")
    expect(select).toHaveValue("__auto__")
    expect(screen.getByRole("option", { name: /^Automatic — this browser \(Europe\/London, GMT/ })).toBeInTheDocument()
    expect(screen.getByText(/^Saved as Europe\/London, GMT/)).toBeInTheDocument()
  })

  it("a zone picked by hand is saved alone and stops the automatic sync in this browser", async () => {
    account.user = user("Europe/London")
    render(<TimeZoneCard />)
    fireEvent.change(screen.getByLabelText("Your time zone"), { target: { value: "Asia/Tokyo" } })
    await waitFor(() => expect(updateMyTimeZone).toHaveBeenCalledWith({ timeZone: "Asia/Tokyo" }))
    await waitFor(() => expect(isTimeZoneManual("u-1")).toBe(true))
    expect(screen.getByText("Picked by hand — this browser won't change it.")).toBeInTheDocument()
  })

  it("Automatic goes back to the browser's zone and lets the sync run again", async () => {
    setTimeZoneManual("u-1", true)
    account.user = user("Asia/Tokyo")
    render(<TimeZoneCard />)
    expect(screen.getByLabelText("Your time zone")).toHaveValue("Asia/Tokyo")
    fireEvent.change(screen.getByLabelText("Your time zone"), { target: { value: "__auto__" } })
    await waitFor(() => expect(updateMyTimeZone).toHaveBeenCalledWith({ timeZone: "Europe/London" }))
    await waitFor(() => expect(isTimeZoneManual("u-1")).toBe(false))
  })

  it("shows nothing against an API without account time zones", () => {
    const old = user(null)
    delete (old as Partial<UserResponse>).timeZone
    account.user = old
    const { container } = render(<TimeZoneCard />)
    expect(container).toBeEmptyDOMElement()
  })
})
