import { ApiError, updateTask, type TaskListItemResponse, type UpdateTaskRequest } from "@/lib/api"
import { addTaskResource, getTaskResources, type ResourceInput } from "@/lib/api/task-resources"
import { apiErrorMessage } from "@/lib/api-error-messages"

/** No retry on a stale version. A partial failure keeps successful changes and identifies the failed tasks. */
export async function editTaskSelection(tasks: readonly TaskListItemResponse[], action: (task: TaskListItemResponse) => Promise<unknown>, reload: () => void | Promise<void>): Promise<string | null> {
  const failures: string[] = []
  for (const task of tasks) {
    try { await action(task) }
    catch (e) { failures.push(`${task.title}: ${e instanceof ApiError && e.code === 1128 ? "Changed by someone else. Reload before trying again." : apiErrorMessage(e, "Could not save this change.")}`) }
  }
  await reload()
  return failures.length ? `Saved ${tasks.length - failures.length} of ${tasks.length} tasks. ${failures.slice(0, 3).join(" ")} ${failures.length > 3 ? `(${failures.length} failed)` : ""}`.trim() : null
}

export function patchTaskSelection(tasks: readonly TaskListItemResponse[], patch: Omit<UpdateTaskRequest, "version">, reload: () => void | Promise<void>) {
  return editTaskSelection(tasks, task => updateTask(task.id, { ...patch, version: task.version }), reload)
}

export function sameResource(a: ResourceInput, b: ResourceInput) {
  return a.slot === b.slot && a.kind === b.kind && (a.kind === "URL" ? a.url === b.url : a.kind === "FILE" ? a.resourceFileId === b.resourceFileId : a.kind === "LIBRARY_ASSET" ? a.libraryAssetId === b.libraryAssetId : a.libraryFolderId === b.libraryFolderId)
}

/** Additive even across mixed values; retrying a partial batch does not add another copy of a saved item. */
export function appendTaskResource(tasks: readonly TaskListItemResponse[], item: ResourceInput, reload: () => void | Promise<void>) {
  return editTaskSelection(tasks, async task => {
    const { data } = await getTaskResources(task.id)
    if (!data.some(existing => sameResource(existing, item))) await addTaskResource(task.id, item)
  }, reload)
}
