export type TaskFinanceStatus = "completed" | "in_progress" | "pending"

/**
 * Sentinel assignee value standing in for the signed-in user until this page
 * is wired to real workspace membership (see useActiveWorkspace / profile.id).
 */
export const CURRENT_USER_LABEL = "You"

export interface FinanceTransaction {
  id: string
  taskName: string
  status: TaskFinanceStatus
  statusNote?: string
  assignee: string | null
  revenue: number
  wage: number
}

/** All amounts are stored in VND. */
export const financeTransactions: FinanceTransaction[] = [
  {
    id: "t1",
    taskName: "Design event banner",
    status: "completed",
    assignee: "Alex Chen",
    revenue: 3_500_000,
    wage: 1_200_000,
  },
  {
    id: "t2",
    taskName: "Edit 30s TVC video",
    status: "completed",
    assignee: "Jordan Lee",
    revenue: 12_000_000,
    wage: 5_000_000,
  },
  {
    id: "t3",
    taskName: "Edit product photos",
    status: "in_progress",
    statusNote: "In progress",
    assignee: CURRENT_USER_LABEL,
    revenue: 1_800_000,
    wage: 700_000,
  },
  {
    id: "t4",
    taskName: "New task",
    status: "pending",
    statusNote: "Waiting to be assigned",
    assignee: null,
    revenue: 0,
    wage: 0,
  },
]

/** Approximate VND per USD, used only for the display toggle. */
export const VND_PER_USD = 25_400

export interface WeeklyIncomePoint {
  day: string
  income: number
}

/** Daily revenue for the current week, in VND. */
export const weeklyIncome: WeeklyIncomePoint[] = [
  { day: "Mon", income: 3_100_000 },
  { day: "Tue", income: 3_100_000 },
  { day: "Wed", income: 5_000_000 },
  { day: "Thu", income: 5_000_000 },
  { day: "Fri", income: 4_000_000 },
  { day: "Sat", income: 4_000_000 },
  { day: "Sun", income: 5_900_000 },
]
