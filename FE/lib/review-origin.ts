/**
 * Video review R1 (V11) — where a review was opened from, carried in the address so going back lands in the same place.
 *
 * - Over any page, the task view is `?task=<id>`; `?taskAsset=<id>` names the output to open (a file clicked in Storage).
 *   It has its own name because Storage already uses `?asset=` for the file it has picked out.
 * - The standalone review page (`/dashboard/tasks/<id>/review`) opened from Storage carries `?from=files&folder=<id>`:
 *   its breadcrumb then reads Storage › folder › Review and the sidebar stays on Storage.
 */

export const TASK_ASSET_PARAM = "taskAsset"
export const REVIEW_FROM_PARAM = "from"
export const REVIEW_FROM_FILES = "files"

const FILES_PATH = "/dashboard/files"
const REVIEW_PAGE = /^\/dashboard\/tasks\/[^/]+\/review\/?$/

/** Storage as the origin of a standalone review page — and the folder it was on (null = Storage's root). */
export interface StorageOrigin {
  folderId: string | null
}

/** The Storage origin a review page's query names, or null when it was not opened from Storage. */
export function storageOriginOf(search: URLSearchParams | string): StorageOrigin | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search
  if (params.get(REVIEW_FROM_PARAM) !== REVIEW_FROM_FILES) return null
  return { folderId: params.get("folder") || null }
}

/** A standalone review page opened from Storage — the sidebar keeps the Storage section for it. */
export function isReviewPageFromStorage(pathname: string, search: string): boolean {
  return REVIEW_PAGE.test(pathname) && storageOriginOf(search) !== null
}

/**
 * The standalone review page of a task, opened from the task view on top of the current page ("Open as a page"). From
 * Storage it keeps that origin and the folder on screen; the output on screen (`taskAsset`) stays open as `asset`.
 */
export function reviewPageHref(taskId: string, currentHref: string): string {
  const current = new URL(currentHref)
  const params = new URLSearchParams()
  const asset = current.searchParams.get(TASK_ASSET_PARAM)
  if (asset) params.set("asset", asset)
  if (current.pathname === FILES_PATH || current.pathname.startsWith(`${FILES_PATH}/`)) {
    params.set(REVIEW_FROM_PARAM, REVIEW_FROM_FILES)
    const folder = current.searchParams.get("folder")
    if (folder) params.set("folder", folder)
  }
  const query = params.toString()
  return `/dashboard/tasks/${encodeURIComponent(taskId)}/review${query ? `?${query}` : ""}`
}

/** Storage at the place a review page came from — the target of its breadcrumb's folder link. */
export function storageHref(origin: StorageOrigin): string {
  return origin.folderId ? `${FILES_PATH}?folder=${encodeURIComponent(origin.folderId)}` : FILES_PATH
}
