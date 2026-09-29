"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRight, CheckCheck, Eye, Lock, Send, UserMinus, type LucideIcon } from "lucide-react"

import {
  ApiError,
  approveAndSendToClient,
  confirmReviewTaskComplete,
  getReviewAssetForTask,
  getReviewClientLink,
  getTask,
  unassignTask,
  updateTaskStatus,
} from "@/lib/api"
import type { ReviewShareLinkResponse, TaskReviewAssetResponse } from "@/lib/api"
import { DROP_ACTION_LABELS, REVIEW_SUBMITTED, type DropAction, type DropPlan } from "@/lib/task-drop"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { ClientLinkDialog } from "@/components/dashboard/review/video-review-panels"

/** What a drop needs to know about the card — both boards' card shapes carry these. */
export interface DroppedTask {
  id: string
  title: string
  version: number
}

type Executable = Exclude<DropPlan, { kind: "blocked" }>

const ACTION_ICONS: Record<DropAction, LucideIcon> = {
  status: ArrowRight,
  unassign: UserMinus,
  "submit-review": Eye,
  "send-to-client": Send,
  "confirm-complete": CheckCheck,
}

function errorText(err: unknown) {
  return err instanceof ApiError ? err.message : "Please try again."
}

/**
 * Runs a board drop (see lib/task-drop.ts). Review drops go through the review page's own endpoints; sending to the
 * client asks first — it creates the client's link — then hands over that link like the review page does.
 * `onSettled` reloads the board: on success that confirms the card's new column, on failure or cancel it puts the
 * card back.
 */
export function useTaskDropActions(onSettled: () => unknown) {
  const [sendDraft, setSendDraft] = useState<{ task: DroppedTask; asset: TaskReviewAssetResponse } | null>(null)
  const [sending, setSending] = useState(false)
  const [clientLink, setClientLink] = useState<{ share: ReviewShareLinkResponse; justSent: boolean } | null>(null)

  /** The cut a review drop acts on — null (and a toast saying why) when there's nothing ready to review. */
  async function readyAsset(task: DroppedTask) {
    const { data } = await getReviewAssetForTask(task.id)
    if (!data || data.pipelineStatus !== "READY") {
      toast.add({
        type: "error",
        title: "Nothing ready to review",
        description: data
          ? "The latest upload is still processing — try again once it's ready."
          : "Upload a cut on the task's review page first.",
      })
      return null
    }
    return data
  }

  async function perform(task: DroppedTask, plan: Executable) {
    try {
      switch (plan.kind) {
        case "status":
          await updateTaskStatus(task.id, { status: plan.status, version: task.version })
          break
        case "unassign":
          await unassignTask(task.id, task.version)
          break
        case "submit-review": {
          // Same gate as the review page: while the client's change request is open, the fix is a new upload —
          // its arrival submits it — not a resubmit of the cut they already turned down.
          const { data: current } = await getTask(task.id)
          if (current.clientReview === "CHANGES") {
            toast.add({
              type: "error",
              title: "The client asked for changes",
              description: "Upload the fixed cut on the task's review page — that sends it back for review.",
            })
            break
          }
          if (!(await readyAsset(task))) break
          await updateTaskStatus(task.id, { status: REVIEW_SUBMITTED, version: task.version })
          toast.add({ type: "success", title: "Submitted for review" })
          break
        }
        case "send-to-client": {
          const asset = await readyAsset(task)
          if (!asset) break
          if (!asset.callerCanSendToClient) {
            toast.add({
              type: "error",
              title: "You can't send this to the client",
              description: "An admin sends it, unless the workspace lets the assigned editor send their own cut.",
            })
            break
          }
          // The card waits in Client Review until the dialog answers; its close settles the board.
          setSendDraft({ task, asset })
          return
        }
        case "confirm-complete":
          await confirmReviewTaskComplete(task.id)
          toast.add({ type: "success", title: "Marked complete" })
          break
      }
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't move the task", description: errorText(err) })
    }
    await onSettled()
  }

  async function send() {
    if (!sendDraft) return
    const { asset } = sendDraft
    setSending(true)
    try {
      await approveAndSendToClient(asset.assetId)
      setSendDraft(null)
      // Nobody is emailed on a first send, so hand the sender the link — same as the review page's button.
      try {
        const { data } = await getReviewClientLink(asset.assetId)
        setClientLink({ share: data, justSent: true })
      } catch {
        toast.add({ type: "success", title: "Sent to the client", description: "The link is on the task's review page." })
      }
    } catch (err) {
      setSendDraft(null)
      toast.add({ type: "error", title: "Couldn't send to the client", description: errorText(err) })
    } finally {
      setSending(false)
      await onSettled()
    }
  }

  const dialogs = (
    <>
      <Dialog
        open={sendDraft !== null}
        onOpenChange={(open) => {
          if (open || sending) return
          setSendDraft(null)
          void onSettled()
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send to the client?</DialogTitle>
            <DialogDescription>
              {sendDraft?.task.title}
              {sendDraft ? ` · ${sendDraft.asset.fileName} · V${sendDraft.asset.versionNumber}` : ""}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This approves the cut and opens the client&apos;s review link, where they can watch, comment and approve.
          </p>
          <DialogFooter>
            {sendDraft && (
              <Button
                variant="ghost"
                className="mr-auto"
                nativeButton={false}
                render={<Link href={`/tasks/${encodeURIComponent(sendDraft.task.id)}/review`} />}
              >
                Open review page
              </Button>
            )}
            <Button
              variant="outline"
              disabled={sending}
              onClick={() => {
                setSendDraft(null)
                void onSettled()
              }}
            >
              Cancel
            </Button>
            <Button className="gap-1.5" disabled={sending} onClick={() => void send()}>
              <Send className="size-3.5" />
              {sending ? "Sending…" : "Send to client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ClientLinkDialog
        link={clientLink}
        onClose={() => setClientLink(null)}
        onShareChange={(share) => setClientLink((prev) => (prev ? { ...prev, share } : prev))}
      />
    </>
  )

  return { perform, dialogs }
}

/**
 * A column's answer while a card is in the air: what dropping here does, or why it can't go here. Nothing on the
 * card's own column (`plan` null) or when no drag is on (`plan` undefined).
 */
export function TaskDropHint({ plan, inline = false }: { plan: DropPlan | null | undefined; inline?: boolean }) {
  if (!plan) return null
  // `inline`: one line inside a heading bar (the project list), so showing it never makes the stage taller.
  if (inline) {
    const Icon = plan.kind === "blocked" ? Lock : ACTION_ICONS[plan.kind]
    const text = plan.kind === "blocked" ? plan.reason : DROP_ACTION_LABELS[plan.kind]
    return (
      <span
        title={text}
        className={cn(
          "ml-auto flex min-w-0 items-center gap-1.5 text-xs duration-150 animate-in fade-in-0",
          plan.kind === "blocked" ? "text-muted-foreground" : "font-medium text-primary"
        )}
      >
        <Icon className="size-3.5 shrink-0" />
        <span className="truncate">{text}</span>
      </span>
    )
  }
  if (plan.kind === "blocked") {
    return (
      <div className="mb-2.5 flex items-start gap-1.5 rounded-lg border border-dashed border-border bg-background/60 px-2.5 py-2 text-xs text-muted-foreground duration-150 animate-in fade-in-0">
        <Lock className="mt-px size-3.5 shrink-0" />
        <span>{plan.reason}</span>
      </div>
    )
  }
  const Icon = ACTION_ICONS[plan.kind]
  return (
    <div className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-2.5 py-2 text-xs font-medium text-primary duration-150 animate-in fade-in-0">
      <Icon className="size-3.5 shrink-0" />
      {DROP_ACTION_LABELS[plan.kind]}
    </div>
  )
}

/** Dims a column that won't take the dragged card, outlines one that will. */
export function dropColumnClass(plan: DropPlan | null | undefined) {
  if (!plan) return undefined
  return cn("transition-[opacity,box-shadow]", plan.kind === "blocked" ? "opacity-60" : "ring-1 ring-primary/30")
}
