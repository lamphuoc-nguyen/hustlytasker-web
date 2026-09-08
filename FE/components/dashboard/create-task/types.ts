export interface CreateTaskFormData {
  clientId: string
  editorId: string
  managerId: string
  taskType: string
  deadline: string
  assigneeId: string
  videoNames: string
  jobPriceUsd: string
  editorRewardVnd: string
  rawFootage: string
  collectedFile: string
  bRolls: string
  references: string
  submission: string
  script: string
  notes: string
}

export const emptyCreateTaskForm: CreateTaskFormData = {
  clientId: "",
  editorId: "",
  managerId: "",
  taskType: "Short form",
  deadline: "",
  assigneeId: "",
  videoNames: "",
  jobPriceUsd: "",
  editorRewardVnd: "",
  rawFootage: "",
  collectedFile: "",
  bRolls: "",
  references: "",
  submission: "",
  script: "",
  notes: "",
}

export function getVideoNames(raw: string): string[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}
