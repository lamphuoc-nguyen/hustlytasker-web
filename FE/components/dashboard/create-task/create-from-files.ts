import { uploadFileForTaskReview } from "@/lib/review-upload"
import type { TaskColumn } from "@/lib/task-status"
import { toast } from "@/components/ui/toast"
import {
  createTasksInScope,
  moveTasksToStage,
  type TaskScope,
} from "@/components/dashboard/create-task/new-task-menu"

/** "Intro cut v2.mp4" → "Intro cut v2". */
function titleOf(file: File) {
  const dot = file.name.lastIndexOf(".")
  return (dot > 0 ? file.name.slice(0, dot) : file.name).trim() || file.name
}

/**
 * Files dropped on a stage: one task per video, named after its file, in that stage, with the file uploaded as its
 * first version. Only a task's assignee may upload to it (the API's hand-off rule), so each new task is assigned to
 * the person dropping — they can hand it on once it's in. Anything that isn't a video is skipped, and said so.
 *
 * `onEach` runs after every task is created and after its upload, so the list can show them as they arrive.
 */
export async function createTasksFromFiles({
  workspaceId,
  scope,
  column,
  files,
  assigneeId,
  onEach,
}: {
  workspaceId: string
  scope: TaskScope
  column: TaskColumn
  files: File[]
  assigneeId: string
  onEach: () => void | Promise<void>
}) {
  const videos = files.filter((f) => f.type.startsWith("video/"))
  const skipped = files.length - videos.length
  if (skipped > 0) {
    toast.add({
      type: "info",
      title: `${skipped} file${skipped === 1 ? "" : "s"} skipped`,
      description: "Only videos become tasks here for now — put other files in the project's Raw files & Assets.",
    })
  }
  if (videos.length === 0) return

  toast.add({
    type: "info",
    title: `Creating ${videos.length} task${videos.length === 1 ? "" : "s"} from files`,
    description: "Each is assigned to you so its file can upload — hand it on once it's in.",
  })

  let uploaded = 0
  const failures: string[] = []
  for (const file of videos) {
    const created = await createTasksInScope(workspaceId, scope, {
      propertySet: "MINIMAL",
      kind: "MEDIA",
      titles: [titleOf(file)],
      assigneeId,
    })
    if ("error" in created) {
      failures.push(`${file.name}: ${created.error}`)
      continue
    }
    await moveTasksToStage(workspaceId, created.ids, column)
    await onEach()
    try {
      await uploadFileForTaskReview(file, { workspaceId, taskId: created.ids[0] })
      uploaded++
    } catch (err) {
      failures.push(`${file.name}: ${err instanceof Error ? err.message : "upload failed"} (the task was created)`)
    }
    await onEach()
  }

  if (failures.length > 0) {
    toast.add({
      type: "error",
      title: `${failures.length} file${failures.length === 1 ? "" : "s"} didn't make it`,
      description: failures.slice(0, 3).join(" · "),
    })
  }
  if (uploaded > 0) {
    toast.add({
      type: "success",
      title: `${uploaded} task${uploaded === 1 ? "" : "s"} created with ${uploaded === 1 ? "its" : "their"} file`,
      description: "Videos finish processing in the background before they play.",
    })
  }
}
