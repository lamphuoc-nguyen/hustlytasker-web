"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Download, Paperclip } from "lucide-react"

import { getHqBoardFiles, getHqFileDownloadUrl } from "@/lib/api"
import type { HqBoardFile } from "@/lib/api"
import { formatBytes } from "@/lib/format-bytes"
import { formatRelativeTime } from "@/lib/notification-meta"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"

/**
 * VX-E20 — the board's Files tab: every file attached to an item on this board, newest first, each linking to its item.
 * Files belong to items, so uploading and deleting stay on the item page; this is the board-wide list.
 */
export default function HqBoardFiles({
  profileId,
  boardId,
  query,
}: {
  profileId: string
  boardId: string
  query: string
}) {
  const [files, setFiles] = useState<HqBoardFile[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getHqBoardFiles(profileId, boardId)
      .then(({ data }) => !cancelled && setFiles(data))
      .catch((err) => !cancelled && setProblem(hqErrorMessage(err, "Couldn't load the files.")))
    return () => {
      cancelled = true
    }
  }, [profileId, boardId])

  if (problem) return <FormAlert variant="error">{problem}</FormAlert>
  if (!files) return <Skeleton className="h-48 w-full" />

  const q = query.trim().toLowerCase()
  const shown = q
    ? files.filter((f) => f.file.fileName.toLowerCase().includes(q) || f.itemTitle.toLowerCase().includes(q))
    : files

  if (shown.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
        <Paperclip className="size-6 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          {files.length === 0
            ? "No files on this board yet — attach them from an item."
            : "No files match your search."}
        </p>
      </div>
    )
  }

  async function download(fileId: string) {
    try {
      window.location.assign(await getHqFileDownloadUrl(profileId, fileId))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't download",
        description: hqErrorMessage(err, "Please try again."),
      })
    }
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">File</th>
            <th className="px-3 py-2 font-medium">Item</th>
            <th className="px-3 py-2 font-medium">Size</th>
            <th className="px-3 py-2 font-medium">Added</th>
            <th className="w-10 px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {shown.map(({ file, itemId, itemTitle }) => (
            <tr key={file.id} className="border-b border-border last:border-0">
              <td className="max-w-[280px] truncate px-3 py-2.5 font-medium text-foreground" title={file.fileName}>
                {file.fileName}
              </td>
              <td className="max-w-[220px] truncate px-3 py-2.5">
                <Link
                  href={`/dashboard/hq/${encodeURIComponent(boardId)}/items/${encodeURIComponent(itemId)}`}
                  className="text-muted-foreground hover:text-foreground hover:underline"
                >
                  {itemTitle}
                </Link>
              </td>
              <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{formatBytes(file.sizeBytes)}</td>
              <td className="px-3 py-2.5 text-xs text-muted-foreground">
                {formatRelativeTime(file.createdAt)}
                {file.uploadedBy ? ` · ${file.uploadedBy.name}` : ""}
              </td>
              <td className="px-3 py-2.5">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Download ${file.fileName}`}
                  onClick={() => void download(file.id)}
                >
                  <Download className="size-4" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
