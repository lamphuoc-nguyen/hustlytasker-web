/**
 * The handful of types, constants and helpers the Files page shares with the pieces it is
 * built from (`files-grid.tsx`, `files-panels.tsx`). Everything else stays private to its
 * own file — this is the seam, not a dumping ground.
 */
import type { HTMLAttributes } from "react"

import { ApiError } from "@/lib/api"
import type { ReviewItemType, ReviewPipelineStatus } from "@/lib/api"

/** Children key for the workspace root, which has no folder id of its own. */
export const ROOT_ALIAS = "root"

export interface UploadItem {
  id: string
  /** Path relative to the drop, e.g. "Shoot/Day 1/clip.mp4" for a dropped folder. */
  name: string
  loadedBytes: number
  totalBytes: number
  /** Children key (`"root"` or a folder id) of the view the upload was started from — where its card shows. */
  folderKey: string
  error: string | null
}

/** A folder/file being moved — by drag, or through the "Move to" dialog. */
export interface MovableItem {
  type: ReviewItemType
  id: string
  name: string
  /** Absent for folders dragged from the rail (the tree endpoint has no rowVersion). */
  rowVersion?: number
  /** Folder the item currently sits in (null = root). */
  containerId: string | null
}

export type DropZoneHandlers = Pick<HTMLAttributes<HTMLElement>, "onDragOver" | "onDragLeave" | "onDrop">
export type DragSourceHandlers = Pick<HTMLAttributes<HTMLElement>, "draggable" | "onDragStart" | "onDragEnd">

// Backend messages are Vietnamese; map the codes this page can hit to English copy.
const REVIEW_ERROR_MESSAGES: Record<number, string> = {
  1147: "The upload session expired. Please upload the file again.",
  1149: "Only image and video files can be uploaded.",
  1230: "Can't restore: an item with the same name already exists in its original location.",
  1314: "That folder or file no longer exists.",
  1315: "Names must be 1–255 characters and can't contain “/”.",
  1316: "An item with that name already exists in the destination folder.",
  1317: "This item was changed by someone else. Refresh and try again.",
  1318: "Folders can't be nested more than 20 levels deep.",
  1319: "A folder can't be moved into itself or one of its subfolders.",
  1320: "The root folder can't be renamed or moved.",
  1321: "This workspace has too many folders to load at once (max 2,000).",
  1322: "The list is out of date. Refresh and try again.",
  1323: "This folder has subfolders (including ones in Recently Deleted), so it can't be ungrouped.",
  1324: "This folder is part of a share link, so it can't be ungrouped.",
  1325: "Only the person who created this folder or a workspace admin can ungroup it.",
  1326: "Select at least 2 files from the same folder to group them.",
  1152: "That version hasn't finished processing yet.",
  1328: "A new version has to be the same kind (video or image) as the file.",
  1329: "That's too many folders to create at once (max 250).",
  1330: "A version is still uploading or processing. Wait for it to finish, then try again.",
  1331: "This file only has one version, so there's nothing to split off.",
  1332: "These files can't be stacked: they must be two different files of the same kind, not from different tasks.",
  1333: "That file is part of a share link. Remove it from the link before stacking it.",
  1334: "That's too much to copy at once (max 500 folders and files).",
  1335: "This folder has more than 1,000 files. Download its subfolders one at a time.",
  // VX-R01: a share link is client access, so it follows the workspace's Team permissions.
  1402: "Your team permissions don't let you send this work to the client — ask a workspace admin to share it.",
}

export function describeError(err: unknown, fallback = "Something went wrong."): string {
  if (err instanceof ApiError && err.code !== undefined && REVIEW_ERROR_MESSAGES[err.code]) {
    return REVIEW_ERROR_MESSAGES[err.code]
  }
  if (err instanceof ApiError && err.status === 429) return "Too many requests. Wait a few minutes and try again."
  return err instanceof Error && err.message ? err.message : fallback
}

export function isProcessing(status: ReviewPipelineStatus | null | undefined): boolean {
  return status === "UPLOADING" || status === "UPLOADED" || status === "PROCESSING"
}

/** `ids` plus every folder below them. */
export function collectSubtree(ids: string[], childIds: Map<string, string[]>): Set<string> {
  const out = new Set<string>()
  const frontier = [...ids]
  while (frontier.length) {
    const id = frontier.pop()!
    if (out.has(id)) continue
    out.add(id)
    frontier.push(...(childIds.get(id) ?? []))
  }
  return out
}
