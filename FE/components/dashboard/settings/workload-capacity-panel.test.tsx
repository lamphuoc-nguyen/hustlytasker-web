import { afterEach, describe, expect, it, vi } from "vitest"
import { render, waitFor } from "@testing-library/react"

import WorkloadCapacityPanel from "@/components/dashboard/settings/workload-capacity-panel"

const getTeamAvailability = vi.fn()

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getTeamAvailability: (...args: unknown[]) => getTeamAvailability(...args),
}))

afterEach(() => {
  vi.useRealTimers()
  getTeamAvailability.mockReset()
})

describe("WorkloadCapacityPanel", () => {
  /**
   * B3: the panel sent bare dates ("2026-09-27"), the API's `start`/`end` are LocalDateTimes, and every load failed
   * with "Tham số 'start' không đúng định dạng". It also took the day from toISOString() — UTC — so early in the
   * morning east of Greenwich it asked for yesterday.
   */
  it("asks for this week as local date-times, from today's local date", async () => {
    // 06:30 local on Sep 27 — still Sep 26 in UTC for any zone ahead of it.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date(2026, 8, 27, 6, 30))
    getTeamAvailability.mockResolvedValue({ data: { rules: [] } })

    render(<WorkloadCapacityPanel workspaceId="ws-1" members={[]} canReadTeam available={false} />)

    await waitFor(() => expect(getTeamAvailability).toHaveBeenCalled())
    expect(getTeamAvailability).toHaveBeenCalledWith("ws-1", "2026-09-27T00:00:00", "2026-10-03T23:59:59")
  })
})
