import type {
  PayrollDiscrepancy,
  PayrollPeriodDetail,
  PayrollPeriodEditorRow,
  PayrollPeriodInfo,
  PayrollPeriodItem,
  PayrollResponse,
  PayrollTaskWithoutPeriod,
} from "@/lib/api"

/**
 * Test-only builders for the Salary page (`GET …/payroll/periods/{id}` and friends) — shared by the kc-salary suites.
 * Figures are dong; ids match lib/test-fixtures/payroll-periods.ts (workspace "ws-1", periods "pp-oct" / "pp-sep").
 */
export function testPeriodInfo(overrides: Partial<PayrollPeriodInfo> = {}): PayrollPeriodInfo {
  return {
    id: "pp-sep",
    workspaceId: "ws-1",
    name: "September 2026",
    status: "LOCKED",
    openedAt: "2026-09-01T00:00:00",
    openedById: "u-owner",
    lockedAt: "2026-10-01T09:00:00",
    lockedById: "u-owner",
    closedAt: null,
    closedById: null,
    legacyMonth: null,
    legacyYear: null,
    version: 2,
    createdAt: "2026-09-01T00:00:00",
    ...overrides,
  }
}

export function testPayment(overrides: Partial<PayrollResponse> = {}): PayrollResponse {
  return {
    id: "pay-1",
    userId: "u-an",
    workspaceId: "ws-1",
    payrollPeriodId: "pp-sep",
    periodName: "September 2026",
    month: null,
    year: null,
    computedBase: 9000000,
    baseSalary: 9000000,
    baseOverrideReason: null,
    bonus: 900000,
    totalAmount: 9900000,
    status: "PAID",
    paidAt: "2026-10-02T10:00:00",
    payoutCurrency: "VND",
    payoutAmount: 9900000,
    payoutRate: 1,
    revertedAt: null,
    revertedById: null,
    revertReason: null,
    createdAt: "2026-10-02T10:00:00",
    ...overrides,
  }
}

export function testEditor(overrides: Partial<PayrollPeriodEditorRow> = {}): PayrollPeriodEditorRow {
  return {
    userId: "u-an",
    username: "an",
    nickname: "An Nguyen",
    member: true,
    taskCount: 5,
    completedRevenue: 9000000,
    adjustmentTotal: 0,
    base: 9000000,
    pendingTaskCount: 1,
    pendingRevenue: 500000,
    overdueExcludedCount: 0,
    overdueExcludedRevenue: 0,
    bonus: { rank: 1, percent: 10, revenue: 9000000, amount: 900000, calculatedAt: "2026-10-01T09:00:00" },
    bonusAmount: 900000,
    total: 9900000,
    payoutCurrency: "VND",
    payoutRate: 1,
    payoutAmount: 9900000,
    paymentStatus: "UNPAID",
    payment: null,
    legacyPaidBaseDelta: null,
    payments: [],
    unpaidReasons: [],
    breakdown: [
      {
        brandName: "Ronda",
        projectName: "October launch",
        projectFolderId: "pf-1",
        projectFolderName: "Edit",
        clientId: 7,
        taskCount: 3,
        totalVnd: 6000000,
      },
      {
        brandName: "Leo Nieto",
        projectName: null,
        projectFolderId: null,
        projectFolderName: null,
        clientId: 8,
        taskCount: 2,
        totalVnd: 3000000,
      },
    ],
    adjustments: [],
    ...overrides,
  }
}

export function testAdjustment(overrides: Partial<PayrollPeriodItem> = {}): PayrollPeriodItem {
  return {
    id: "adj-1",
    payrollPeriodId: "pp-oct",
    periodName: "October 2026",
    kind: "ADJUSTMENT",
    taskId: null,
    assigneeId: "u-an",
    valueVnd: -150000,
    editorCurrency: null,
    editorAmount: null,
    title: null,
    clientId: null,
    clientName: null,
    brandName: null,
    projectName: null,
    projectFolderId: null,
    projectFolderName: null,
    completedAt: null,
    reconstructed: false,
    reason: "One cut redone for free",
    sourceItemId: null,
    createdById: "u-owner",
    createdAt: "2026-10-05T10:00:00",
    ...overrides,
  }
}

export function testTaskWithoutPeriod(overrides: Partial<PayrollTaskWithoutPeriod> = {}): PayrollTaskWithoutPeriod {
  return {
    id: "t-1",
    title: "Imported reel",
    status: "Hoàn tất",
    completed: true,
    assigneeId: "u-an",
    assigneeName: "An Nguyen",
    value: 400000,
    clientId: 7,
    version: 3,
    completedAt: "2026-10-03T10:00:00",
    createdAt: "2026-10-01T10:00:00",
    ...overrides,
  }
}

export function testDiscrepancy(overrides: Partial<PayrollDiscrepancy> = {}): PayrollDiscrepancy {
  return {
    itemId: "item-1",
    taskId: "t-9",
    title: "Brand film",
    kinds: ["VALUE_CHANGED"],
    assigneeId: "u-an",
    assigneeName: "An Nguyen",
    itemValueVnd: 500000,
    itemCompletedAt: "2026-09-20T10:00:00",
    brandName: "Ronda",
    projectName: "October launch",
    projectFolderName: null,
    reconstructed: false,
    taskExists: true,
    liveStatus: "Hoàn tất",
    liveCompleted: true,
    liveAssigneeId: "u-an",
    liveAssigneeName: "An Nguyen",
    liveValue: 600000,
    livePayrollPeriodId: "pp-sep",
    deltaVnd: 100000,
    adjustment: null,
    ...overrides,
  }
}

/** A LOCKED September with two editors (An unpaid, Thu paid) unless overridden. */
export function testDetail(overrides: Partial<PayrollPeriodDetail> = {}): PayrollPeriodDetail {
  const editors = overrides.editors ?? [
    testEditor(),
    testEditor({
      userId: "u-thu",
      username: "thu",
      nickname: "Thu Tran",
      base: 8000000,
      completedRevenue: 8000000,
      bonus: { rank: 2, percent: 10, revenue: 8000000, amount: 800000, calculatedAt: "2026-10-01T09:00:00" },
      bonusAmount: 800000,
      total: 8800000,
      payoutAmount: 8800000,
      paymentStatus: "PAID",
      payment: testPayment({ id: "pay-thu", userId: "u-thu", baseSalary: 8000000, computedBase: 8000000, bonus: 800000, totalAmount: 8800000 }),
      payments: [
        testPayment({ id: "pay-thu", userId: "u-thu", baseSalary: 8000000, computedBase: 8000000, bonus: 800000, totalAmount: 8800000 }),
      ],
    }),
  ]
  return {
    period: testPeriodInfo(),
    source: "SNAPSHOT",
    reconstructed: false,
    unfinishedTaskCount: 0,
    discrepancyCount: 0,
    totals: {
      editorCount: editors.length,
      base: 17000000,
      bonus: 1700000,
      total: 18700000,
      paid: 8800000,
      paidCount: 1,
      unpaidCount: 1,
    },
    editors,
    tasksWithoutPeriodCount: 0,
    tasksWithoutPeriod: [],
    ratesAsOf: null,
    ratesLive: true,
    ...overrides,
  }
}
