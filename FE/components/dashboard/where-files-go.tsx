"use client"

import { CircleHelp, FolderOpen, Link2, PlayCircle } from "lucide-react"

import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"

const PLACES = [
  {
    icon: FolderOpen,
    title: "Raw files & assets",
    body: "The project's own storage — footage, logos, music. Shared by every task in the project. Uploading here never creates a task.",
  },
  {
    icon: Link2,
    title: "Links & resources",
    body: "Drive folders, moodboards, reference accounts — outside material for the whole project.",
  },
  {
    icon: PlayCircle,
    title: "A task's raw footage",
    body: "The “Add source” link on one task: just that task's footage. The finished cut is uploaded on the task itself and goes to review.",
  },
]

/**
 * VX-E02 — the question new people get stuck on: where raw footage goes versus shared resources versus one task's own
 * link. Contextual help, opened where the choice is made.
 */
export default function WhereFilesGo({ label = "What goes where?" }: { label?: string }) {
  return (
    <Popover>
      <PopoverTrigger className="flex items-center gap-1 rounded-md px-1 text-xs text-muted-foreground hover:text-foreground">
        <CircleHelp className="size-3.5" />
        {label}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-3 p-4">
        <PopoverTitle className="text-sm font-semibold">Where raw footage and assets go</PopoverTitle>
        <ul className="flex flex-col gap-3">
          {PLACES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex gap-2.5">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-xs text-muted-foreground">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
