"use client"

import { useState, type ComponentProps } from "react"
import dynamic from "next/dynamic"

import type TaskDetailModalImpl from "@/components/dashboard/task-detail-modal"

// The real modal is ~1.9k lines and drags in the video/PDF review stack
// (hls.js etc.). Every list view mounts it up front with `taskId={null}`, so a
// static import made each of those routes compile — and ship — all of it.
// Loading it client-only on the first open keeps it out of their bundles.
const LazyTaskDetailModal = dynamic(() => import("@/components/dashboard/task-detail-modal"), {
  ssr: false,
})

type TaskDetailModalProps = ComponentProps<typeof TaskDetailModalImpl>

export default function TaskDetailModal(props: TaskDetailModalProps) {
  // Latches once a task is opened, so the modal stays mounted afterwards and
  // its close animation still plays.
  const [opened, setOpened] = useState(false)
  if (props.taskId && !opened) setOpened(true)
  if (!opened && !props.taskId) return null
  return <LazyTaskDetailModal {...props} />
}
