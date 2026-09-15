export interface TeamPerformanceMember {
  id: string
  name: string
  avatarUrl?: string
  tasksAssigned: number
  tasksCompleted: number
  onTimeCompleted: number
  /** Percentage-point change in score vs. the previous period. */
  trend: number
}

export const teamPerformancePeriod = "Week of Jun 9 to 13"

export const teamPerformance: TeamPerformanceMember[] = [
  { id: "p1", name: "Bao Phuc", tasksAssigned: 18, tasksCompleted: 17, onTimeCompleted: 16, trend: 4 },
  { id: "p2", name: "Julia Tran", tasksAssigned: 15, tasksCompleted: 13, onTimeCompleted: 12, trend: 2 },
  { id: "p3", name: "Minh Anh", tasksAssigned: 16, tasksCompleted: 12, onTimeCompleted: 9, trend: -1 },
  { id: "p4", name: "Kevin Ng", tasksAssigned: 14, tasksCompleted: 9, onTimeCompleted: 6, trend: -5 },
  { id: "p5", name: "Fordes01", tasksAssigned: 12, tasksCompleted: 5, onTimeCompleted: 2, trend: -9 },
]
