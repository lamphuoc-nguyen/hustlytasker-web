export type FileKind = "image" | "video" | "audio" | "document" | "archive" | "other"

export interface FileAsset {
  id: string
  name: string
  sizeBytes: number
  kind: FileKind
  collectionId: string | null
  /** Only set for locally-uploaded images — an `URL.createObjectURL` blob URL. */
  previewUrl?: string
  uploadedBy: string
  createdAt: string
  deletedAt: string | null
}

export interface FileCollection {
  id: string
  name: string
}

export interface ShareLink {
  id: string
  fileId: string
  fileName: string
  url: string
  createdAt: string
}

export function kindFromMimeType(mimeType: string): FileKind {
  if (mimeType.startsWith("image/")) return "image"
  if (mimeType.startsWith("video/")) return "video"
  if (mimeType.startsWith("audio/")) return "audio"
  if (mimeType === "application/pdf" || mimeType.startsWith("text/")) return "document"
  if (mimeType.includes("zip") || mimeType.includes("compressed")) return "archive"
  return "other"
}

export const demoCollections: FileCollection[] = [
  { id: "col-broll", name: "B-roll Library" },
  { id: "col-deliverables", name: "Client Deliverables" },
]

export const demoAssets: FileAsset[] = [
  {
    id: "demo-1",
    name: "Sunset_Rooftop_Final.mp4",
    sizeBytes: 482_000_000,
    kind: "video",
    collectionId: "col-deliverables",
    uploadedBy: "Alex Rivera",
    createdAt: "2026-08-20T14:30:00.000Z",
    deletedAt: null,
  },
  {
    id: "demo-2",
    name: "Product_Shot_01.jpg",
    sizeBytes: 6_400_000,
    kind: "image",
    collectionId: "col-broll",
    uploadedBy: "Jamie Park",
    createdAt: "2026-08-19T09:15:00.000Z",
    deletedAt: null,
  },
  {
    id: "demo-3",
    name: "Interview_RawAudio.wav",
    sizeBytes: 88_000_000,
    kind: "audio",
    collectionId: null,
    uploadedBy: "Alex Rivera",
    createdAt: "2026-08-18T11:00:00.000Z",
    deletedAt: null,
  },
  {
    id: "demo-4",
    name: "Brand_Guidelines.pdf",
    sizeBytes: 2_100_000,
    kind: "document",
    collectionId: "col-deliverables",
    uploadedBy: "Morgan Lee",
    createdAt: "2026-08-17T16:45:00.000Z",
    deletedAt: null,
  },
  {
    id: "demo-5",
    name: "Drone_Broll_Pack.zip",
    sizeBytes: 950_000_000,
    kind: "archive",
    collectionId: "col-broll",
    uploadedBy: "Jamie Park",
    createdAt: "2026-08-16T08:20:00.000Z",
    deletedAt: null,
  },
]
