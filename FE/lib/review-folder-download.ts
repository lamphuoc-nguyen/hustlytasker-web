import { getReviewFolderManifest } from "@/lib/api"
import type { ReviewFolderManifestFile } from "@/lib/api"

// The File System Access API isn't in the DOM typings yet; only the bits used here.
interface WritableFileHandle {
  createWritable(): Promise<WritableStream<Uint8Array>>
}
interface DirectoryHandle {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<WritableFileHandle>
}
type DirectoryPicker = (options?: { mode?: "readwrite" }) => Promise<DirectoryHandle>

export interface FolderDownloadResult {
  total: number
  saved: number
  failed: number
  /** "folder": written into a folder the user picked, subfolders kept. "browser": one browser download per file. */
  mode: "folder" | "browser"
  cancelled: boolean
}

/** Starts a browser download from a signed link that already carries `Content-Disposition: attachment`. */
export function startBrowserDownload(url: string) {
  const link = document.createElement("a")
  link.href = url
  link.rel = "noopener"
  document.body.appendChild(link)
  link.click()
  link.remove()
}

async function writeInto(root: DirectoryHandle, relPath: string, response: Response) {
  const segments = relPath.split("/").filter(Boolean)
  const fileName = segments.pop() ?? "download"
  let directory = root
  for (const segment of segments) directory = await directory.getDirectoryHandle(segment, { create: true })
  const handle = await directory.getFileHandle(fileName, { create: true })
  const writable = await handle.createWritable()
  if (!response.body) throw new Error("Empty response.")
  // Streams straight to disk, so large videos never sit in memory; pipeTo closes the file when done.
  await response.body.pipeTo(writable)
}

/**
 * Downloads every finished file under a folder. Must be called straight from a click: the folder picker needs it.
 * Where the browser supports it the user picks a folder and the tree is recreated there; otherwise (or if storage
 * refuses the page's requests) each file becomes a normal browser download, without subfolders.
 */
export async function downloadReviewFolder(workspaceId: string, folderKey: string): Promise<FolderDownloadResult> {
  const picker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
  let directory: DirectoryHandle | null = null
  if (picker) {
    try {
      directory = await picker.call(window, { mode: "readwrite" })
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { total: 0, saved: 0, failed: 0, mode: "folder", cancelled: true }
      }
      directory = null
    }
  }

  const fetchManifest = async () =>
    (await getReviewFolderManifest(folderKey, folderKey === "root" ? workspaceId : undefined)).data.files
  let files: ReviewFolderManifestFile[] = await fetchManifest()
  const total = files.length
  if (total === 0) return { total, saved: 0, failed: 0, mode: directory ? "folder" : "browser", cancelled: false }

  if (directory) {
    let saved = 0
    let failed = 0
    let refreshed = false
    for (let i = 0; i < files.length; i++) {
      let file = files[i]
      try {
        let response = await fetch(file.url)
        // Links last 15 minutes; a long download can outlive them. Ask for fresh ones once.
        if (response.status === 403 && !refreshed) {
          refreshed = true
          files = await fetchManifest()
          file = files.find((f) => f.versionId === file.versionId) ?? file
          response = await fetch(file.url)
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        await writeInto(directory, file.relPath, response)
        saved++
      } catch {
        failed++
        // Nothing has worked from the first file on: most likely storage blocks page requests. Fall back.
        if (saved === 0 && failed === 1) {
          for (const f of files) startBrowserDownload(f.url)
          return { total, saved: total, failed: 0, mode: "browser", cancelled: false }
        }
      }
    }
    return { total, saved, failed, mode: "folder", cancelled: false }
  }

  for (const file of files) {
    startBrowserDownload(file.url)
    // A short gap so the browser doesn't drop downloads started in the same instant.
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  return { total, saved: total, failed: 0, mode: "browser", cancelled: false }
}
