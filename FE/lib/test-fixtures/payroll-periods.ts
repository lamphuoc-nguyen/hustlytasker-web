import type { ApiResponse, PayrollPeriod, PayrollPeriodListResponse } from "@/lib/api"

/**
 * Test-only builders for the payroll period list (`GET …/payroll/periods`) — shared by the round-C suites that mock
 * `listPayrollPeriods`. Call `resetPayrollPeriodsCache()` in `beforeEach` too: the hook caches per workspace.
 */
export function okResponse<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "Success", data }
}

export function testPeriod(
  id: string,
  status: PayrollPeriod["status"],
  name: string,
  overrides: Partial<PayrollPeriod> = {},
): PayrollPeriod {
  return {
    id,
    workspaceId: "ws-1",
    name,
    status,
    openedAt: null,
    openedById: null,
    lockedAt: null,
    lockedById: null,
    closedAt: null,
    closedById: null,
    legacyMonth: null,
    legacyYear: null,
    version: 0,
    createdAt: "2026-10-01T00:00:00",
    updatedAt: "2026-10-01T00:00:00",
    taskCount: null,
    completedTaskCount: null,
    unfinishedTaskCount: null,
    payTotalVnd: null,
    bonusTotalVnd: null,
    ...overrides,
  }
}

/** Newest first: October (open), September (locked), August (closed). */
export const OCT_2026 = testPeriod("pp-oct", "OPEN", "October 2026")
export const SEP_2026 = testPeriod("pp-sep", "LOCKED", "September 2026")
export const AUG_2026 = testPeriod("pp-aug", "CLOSED", "August 2026")

export function testPeriodList(overrides: Partial<PayrollPeriodListResponse> = {}): PayrollPeriodListResponse {
  return {
    periods: [OCT_2026, SEP_2026, AUG_2026],
    defaultPeriodId: OCT_2026.id,
    suggestedName: "November 2026",
    tasksWithoutPeriodCount: null,
    ...overrides,
  }
}

/** A workspace with no period yet (owner decision Q2: periods are created by hand). */
export function emptyPeriodList(): PayrollPeriodListResponse {
  return { periods: [], defaultPeriodId: null, suggestedName: "October 2026", tasksWithoutPeriodCount: 0 }
}
