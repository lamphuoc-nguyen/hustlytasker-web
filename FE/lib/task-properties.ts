export const TASK_PROPERTY_LABELS = {
  MANAGER: "Manager", ASSIGNEE: "Assignee", DEADLINE: "Deadline", TASK_TYPE: "Task type",
  PRICING: "Pricing", PERIOD: "Period", TAGS: "Tags", RAW_FOOTAGE: "Raw footage", BROLLS: "B-rolls",
  COLLECT_FILES: "Collect files", SUBMISSION_FOLDER: "Submission folder", REFERENCES: "References",
} as const

export type TaskPropertyKey = keyof typeof TASK_PROPERTY_LABELS | `col:${string}`
/** Missing metadata is the legacy/full view; [] deliberately enables nothing optional. */
export function hasTaskProperty(task: { propertySet?: string[] | null }, key: string): boolean {
  return task.propertySet == null || task.propertySet.includes(key)
}
export const COLUMN_PROPERTY: Partial<Record<string, TaskPropertyKey>> = {
  type: "TASK_TYPE", due: "DEADLINE", assignee: "ASSIGNEE", pricing: "PRICING", period: "PERIOD", raw: "RAW_FOOTAGE",
}
