import { completeResourceFile, initiateResourceFile, type ResourceFileInfo } from "./api/task-resources"

/** Resource bytes go directly to storage. This path never uses the review upload or task-delivery APIs. */
export async function uploadResourceFile(options: {
  file: File; workspaceId: string; taskId?: string; idempotencyKey: string; signal?: AbortSignal; onProgress?: (percent: number) => void
}): Promise<ResourceFileInfo> {
  const { file, workspaceId, taskId, idempotencyKey, signal, onProgress } = options
  if (!file.size || file.size > 2 * 1024 ** 3) throw new Error("Choose a file between 1 byte and 2 GB.")
  const { data: ticket } = await initiateResourceFile(workspaceId, file, idempotencyKey, taskId)
  if (ticket.status === "READY") return (await completeResourceFile(ticket.id, [])).data
  const parts: { partNumber: number; etag: string }[] = []
  if (ticket.putUrl) {
    await put(ticket.putUrl, file, ticket.contentType, signal, onProgress)
  } else {
    let sent = 0
    for (const part of ticket.parts) {
      const chunk = file.slice((part.partNumber - 1) * ticket.partSizeBytes, part.partNumber * ticket.partSizeBytes)
      const etag = await put(part.url, chunk, null, signal, percent => onProgress?.((sent + chunk.size * percent / 100) / file.size * 100))
      if (!etag) throw new Error("Storage did not confirm this part. Retry the upload.")
      parts.push({ partNumber: part.partNumber, etag }); sent += chunk.size
    }
  }
  const result = (await completeResourceFile(ticket.id, parts)).data
  onProgress?.(100)
  return result
}

function put(url: string, bytes: Blob, contentType: string | null, signal?: AbortSignal, progress?: (percent: number) => void): Promise<string | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return }
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    const clean = () => signal?.removeEventListener("abort", abort)
    xhr.open("PUT", url)
    if (contentType) xhr.setRequestHeader("Content-Type", contentType)
    xhr.upload.onprogress = e => { if (e.lengthComputable) progress?.(e.loaded / e.total * 100) }
    xhr.onload = () => { clean(); if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.getResponseHeader("ETag")); else reject(new Error("Upload failed. Retry this file.")) }
    xhr.onerror = () => { clean(); reject(new Error("Connection lost. Retry this file.")) }
    xhr.onabort = () => { clean(); reject(new DOMException("Upload cancelled", "AbortError")) }
    signal?.addEventListener("abort", abort, { once: true })
    xhr.send(bytes)
  })
}
