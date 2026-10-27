"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatMoney, formatVnd } from "@/lib/currency"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { useExchangeRates } from "@/lib/hooks/use-exchange-rates"
import { quoteVnd, readPricingAmount } from "@/lib/pricing-amount"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { getVideoNames, type CreateTaskFormData } from "@/components/dashboard/create-task/types"
import { taskKindOption } from "@/components/dashboard/create-task/task-kinds"

interface StepPreviewProps {
  form: CreateTaskFormData
  members: WorkspaceMemberRow[]
  /** Payroll period round C — the period the task(s) will be created in ("No period" when none is open). */
  periodLabel?: string
}

export function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex max-w-full items-center truncate rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background">
      {children}
    </span>
  )
}

export function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Pill>{value || "—"}</Pill>
    </div>
  )
}

export function Section({
  title,
  defaultOpen = false,
  children,
}: {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="flex flex-col rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-between px-3.5 py-2.5 text-sm font-semibold text-foreground"
      >
        {title}
        <ChevronDown
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open && <div className="flex flex-col gap-2.5 border-t border-border px-3.5 py-3">{children}</div>}
    </div>
  )
}

/** Nothing picked: the server makes the creator the Manager (QA VQ-16, catalogue [ADD-11] a). */
const DEFAULT_MANAGER_LABEL = "You (default)"

export default function StepPreview({ form, members, periodLabel }: StepPreviewProps) {
  const assignee = members.find((m) => m.userId === form.assigneeId)
  const manager = form.managerId ? members.find((m) => m.userId === form.managerId) : undefined
  const videoNames = getVideoNames(form.videoNames, form.kind)
  const kind = taskKindOption(form.kind)
  // The amounts as typed in step 3 (grouped the way their currency is written); "—" for one that can't be read.
  const clientPrice = readPricingAmount(form.jobPriceUsd, form.clientCurrency)
  const editorPay = readPricingAmount(form.editorRewardVnd, form.editorCurrency)
  // Revenue is what the client pays, in dong at today's rates — the same figure as step 3 and "Create several tasks".
  const rates = useExchangeRates()
  const revenueVnd = clientPrice != null ? quoteVnd(clientPrice, form.clientCurrency, rates) : null

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Section title="General information" defaultOpen>
          <PreviewRow
            label="Client"
            value={
              !form.client ? "" : form.client.kind === "new" ? `New client · ${form.client.name}` : form.client.label
            }
          />
          <PreviewRow label="Kind" value={kind.label} />
          <PreviewRow label="Task type" value={form.taskType} />
          <PreviewRow label="Deadline" value={form.deadline} />
          <PreviewRow
            label="Manager"
            value={!form.managerId ? DEFAULT_MANAGER_LABEL : manager ? memberDisplayName(manager) : ""}
          />
          {periodLabel !== undefined && <PreviewRow label="Period" value={periodLabel} />}
          <PreviewRow label="Editor" value={assignee ? memberDisplayName(assignee) : "Task queue"} />
        </Section>

        <Section title={`${kind.namesStep.title} (${String(videoNames.length).padStart(2, "0")})`} defaultOpen>
          {videoNames.length === 0 ? (
            <span className="text-xs text-muted-foreground">No videos added.</span>
          ) : (
            videoNames.map((name, i) => <Pill key={i}>{name}</Pill>)
          )}
        </Section>
      </div>

      <Section title="Finance" defaultOpen>
        <div className="grid grid-cols-2 gap-3">
          <PreviewRow label="Client price" value={clientPrice != null ? formatMoney(clientPrice, form.clientCurrency) : ""} />
          <PreviewRow label="Editor pay" value={editorPay != null ? formatMoney(editorPay, form.editorCurrency) : ""} />
        </div>
        <PreviewRow label="Revenue" value={revenueVnd != null ? formatVnd(revenueVnd) : ""} />
      </Section>

      <Section title="Assets" defaultOpen>
        <PreviewRow label="Raw footage" value={form.rawFootage} />
        <PreviewRow label="Collected file" value={form.collectedFile} />
        <PreviewRow label="B-rolls" value={form.bRolls} />
        <PreviewRow label="References" value={form.references} />
        <PreviewRow label="Submission" value={form.submission} />
        <PreviewRow label="Script" value={form.script} />
      </Section>

      <Section title="Notations" defaultOpen>
        {form.notes ? (
          <div
            className="max-h-32 overflow-y-auto text-sm text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
            dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(form.notes) }}
          />
        ) : (
          <span className="text-xs text-muted-foreground">No notes added.</span>
        )}
      </Section>
    </div>
  )
}
