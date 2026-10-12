import { apiFetch, apiFetchBlob } from "./client"

// ─── A task's Project file tab (V61, /tasks/{id}/project-files and /tasks/{id}/handoff) ─────────────

export interface TaskProjectFile {
  id: string
  fileName: string
  contentType: string | null
  sizeBytes: number
  /** A workspace member's user id — named from the member list. */
  uploadedById: string | null
  createdAt: string
  /** The newest upload; the rest are backups. */
  current: boolean
  canDelete: boolean
}

export interface TaskHandoffLink {
  label: string | null
  url: string
}

export interface TaskProjectFiles {
  files: TaskProjectFile[]
  notes: string
  links: TaskHandoffLink[]
  handoffUpdatedAt: string | null
  handoffUpdatedById: string | null
  /** Workspace admins and the task's assignee back up, link and write notes. */
  canEdit: boolean
}

/** Backend `ErrorCode` numbers. */
export const TASK_PROJECT_FILE_TOO_LARGE = 1505
export const TASK_PROJECT_FILE_LIMIT = 1507
/** 2 GB — the same cap the API checks before any byte moves. */
export const TASK_PROJECT_FILE_MAX_BYTES = 2 * 1024 * 1024 * 1024

const base = (taskId: string) => `/api/v1/tasks/${encodeURIComponent(taskId)}`

export async function getTaskProjectFiles(taskId: string) {
  return apiFetch<TaskProjectFiles>(`${base(taskId)}/project-files`)
}

/**
 * Backs up one project file: a ticket, the PUT straight to storage (with progress), then complete. Answers the tab's
 * new state, with this file as the current one.
 */
export async function uploadTaskProjectFile(
  taskId: string,
  file: File,
  onProgress?: (loaded: number, total: number) => void
): Promise<TaskProjectFiles> {
  const contentType = file.type || "application/octet-stream"
  const { data: ticket } = await apiFetch<{ fileId: string; uploadUrl: string; contentType: string }>(
    `${base(taskId)}/project-files`,
    { method: "POST", body: JSON.stringify({ fileName: file.name, contentType, sizeBytes: file.size }) }
  )
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open("PUT", ticket.uploadUrl)
    request.setRequestHeader("Content-Type", ticket.contentType)
    request.upload.onprogress = (event) => onProgress?.(event.loaded, event.total || file.size)
    request.onload = () =>
      request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error("The upload didn't go through. Try again."))
    request.onerror = () => reject(new Error("The upload didn't go through. Check your connection and try again."))
    request.send(file)
  })
  const { data } = await apiFetch<TaskProjectFiles>(
    `${base(taskId)}/project-files/${encodeURIComponent(ticket.fileId)}/complete`,
    { method: "POST" }
  )
  return data
}

export async function getTaskProjectFileDownloadUrl(taskId: string, fileId: string): Promise<string> {
  const { data } = await apiFetch<{ url: string }>(
    `${base(taskId)}/project-files/${encodeURIComponent(fileId)}/download-url`
  )
  return data.url
}

export async function deleteTaskProjectFile(taskId: string, fileId: string) {
  return apiFetch<TaskProjectFiles>(`${base(taskId)}/project-files/${encodeURIComponent(fileId)}`, {
    method: "DELETE",
  })
}

export async function saveTaskHandoff(taskId: string, handoff: { notes: string; links: TaskHandoffLink[] }) {
  return apiFetch<TaskProjectFiles>(`${base(taskId)}/handoff`, {
    method: "PUT",
    body: JSON.stringify(handoff),
  })
}

/** The handoff package — the current project file and HANDOFF.txt — saved as one zip. */
export async function downloadTaskHandoffPackage(taskId: string, fileName: string): Promise<void> {
  const blob = await apiFetchBlob(`${base(taskId)}/handoff/package`)
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}
