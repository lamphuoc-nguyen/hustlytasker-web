import { FileText, FolderKanban, PlayCircle, type LucideIcon } from "lucide-react"

import type { TaskKind } from "@/lib/api"
import { TASK_TYPES } from "@/lib/constants/task"

/** What a Document task holds — its `type`, in place of a video format. */
export const DOCUMENT_TASK_TYPES = ["Script", "Brief", "Copy"] as const

interface TaskKindOption {
  kind: TaskKind
  label: string
  description: string
  icon: LucideIcon
  /** Wizard step 2's name and hint for this kind. */
  namesStep: { title: string; subtitle: string }
  /** The Task Type choices, and the one picked when switching to this kind. */
  types: readonly string[]
}

/** The "New task" menu (VX-D26), in its order. */
export const TASK_KIND_OPTIONS: readonly TaskKindOption[] = [
  {
    kind: "MEDIA",
    label: "Media",
    description: "Video, image or audio",
    icon: PlayCircle,
    namesStep: { title: "Media", subtitle: "Name each piece for the editor — one task per line." },
    types: TASK_TYPES,
  },
  {
    kind: "DOCUMENT",
    label: "Document",
    description: "Script, brief or text content",
    icon: FileText,
    namesStep: { title: "Documents", subtitle: "Name each document — one task per line, written in the app." },
    types: DOCUMENT_TASK_TYPES,
  },
  {
    kind: "PARENT",
    label: "Parent deliverable",
    description: "Group main video and extra outputs",
    icon: FolderKanban,
    namesStep: {
      title: "Deliverable",
      subtitle: "Name the main deliverable. Each variant is uploaded as its own output with its own versions.",
    },
    types: TASK_TYPES,
  },
]

export function taskKindOption(kind: TaskKind): TaskKindOption {
  return TASK_KIND_OPTIONS.find((o) => o.kind === kind) ?? TASK_KIND_OPTIONS[0]
}
