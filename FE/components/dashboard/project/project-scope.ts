/**
 * Video review R1 (V08) — a project page's address: WHICH tasks (`?folder=`, the subfolder scope) and HOW they are shown
 * (`?view=`) are two separate things. Switching List / Kanban / Folders keeps the subfolder; only "Back to project" (or a
 * link to the project itself) leaves it. A reload, a shared link or the browser's Back therefore reopen the same subfolder
 * in the same view.
 */

export type ProjectViewName = "list" | "kanban" | "folders" | "workload" | "calendar" | "analytics"

const VIEWS: readonly ProjectViewName[] = ["list", "kanban", "folders", "workload", "calendar", "analytics"]

/** The view the address names (`?view=`), or undefined when it names none (the account's default view applies). */
export function requestedProjectView(view: string | null | undefined): ProjectViewName | undefined {
  return VIEWS.find((v) => v === view)
}

/** The address after switching to `next` — the subfolder (`?folder=`) and every other parameter stay. */
export function projectViewHref(currentHref: string, next: ProjectViewName): string {
  const url = new URL(currentHref)
  url.searchParams.set("view", next)
  return `${url.pathname}${url.search}`
}

/** The address of "Back to project": the same view at the project's top level — only the subfolder is dropped. */
export function leaveFolderHref(currentHref: string): string {
  const url = new URL(currentHref)
  url.searchParams.delete("folder")
  return `${url.pathname}${url.search}`
}

/**
 * The subfolder scope of a project page: none, still loading, open, or gone (deleted, or not a folder of this project).
 * A gone folder must not scope anything — it would show an empty project and make New Task fail.
 */
export type ProjectFolderScope = "none" | "loading" | "open" | "gone"

export function projectFolderScope(
  folderId: string | null | undefined,
  foldersLoaded: boolean,
  folders: readonly { id: string }[]
): ProjectFolderScope {
  if (!folderId) return "none"
  if (folders.some((f) => f.id === folderId)) return "open"
  return foldersLoaded ? "gone" : "loading"
}
