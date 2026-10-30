"use client"

import { useEffect, useId, useState } from "react"
import { ArrowRight } from "lucide-react"

import { getWorkspaceSettings, updateWorkspaceSettings } from "@/lib/api"
import type { WorkspaceSettingsResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES } from "@/lib/api/types"
import { TASK_STATUS_LABELS } from "@/lib/constants/task"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { PolicyRow } from "@/components/dashboard/settings/team-permissions-panel"
import {
  IDLE_DAYS_MAX,
  IDLE_DAYS_MIN,
  IDLE_WAITS,
  automationChanges,
  automationDirty,
  automationDraftFrom,
  automationValid,
  clampIdleDays,
  idleDaysError,
  idleWaitState,
  reopenAfterFeedbackState,
  type AutomationDraft,
  type AutomationSwitchKey,
  type IdleDaysKey,
} from "@/components/dashboard/settings/automation-settings"

const S = TASK_STATUS_LABELS
const C2_TITLE = "Move task when the client requests changes"
const T5_TITLE = "Remind when a task sits still"

/**
 * Agency settings → Media & workflow (VX-E06, status automation v2 spec 7.1-7.4): every step the board may take by
 * itself — the core moves (C1-C3), the optional automations (T1-T3) and the idle reminders (T5) — each saying what
 * happens and when, since an automation nobody expects is worse than none. Every switch is off until an admin turns it
 * on. Edited as a draft and saved together (one PATCH with only what changed), like Team permissions; T4 lives there.
 */
export default function MediaWorkflowPanel({
  workspaceId,
  canEdit,
  onOpenTeamPermissions,
}: {
  workspaceId: string
  canEdit: boolean
  /** Shows a way to the Team permissions tab, where "Lock task status for editors" lives. */
  onOpenTeamPermissions?: () => void
}) {
  const [saved, setSaved] = useState<WorkspaceSettingsResponse | null>(null)
  const [draft, setDraft] = useState<AutomationDraft | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    getWorkspaceSettings(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setSaved(data)
        setDraft(automationDraftFrom(data))
      })
      .catch((err) => {
        if (!cancelled) setLoadError(apiErrorMessage(err, "Couldn't load the workflow settings."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  if (loadError) return <FormAlert variant="error">{loadError}</FormAlert>
  if (!saved || !draft) return <p className="text-sm text-muted-foreground">Loading…</p>

  const dirty = automationDirty(saved, draft)
  const valid = automationValid(draft)
  const locked = !canEdit || saving
  const reopen = reopenAfterFeedbackState(saved, draft)

  function setSwitch(key: AutomationSwitchKey, on: boolean) {
    setDraft((d) => (d ? { ...d, [key]: on } : d))
  }

  function setDays(key: IdleDaysKey, text: string) {
    setDraft((d) => (d ? { ...d, [key]: text } : d))
  }

  /** Leaving a day count tidies it: a whole number in 1-30, or the saved count when nothing usable was typed. */
  function tidyDays(key: IdleDaysKey) {
    const fallback = saved![key]
    setDraft((d) => (d ? { ...d, [key]: clampIdleDays(d[key], fallback) } : d))
  }

  async function save() {
    if (!saved || !draft) return
    const changes = automationChanges(saved, draft)
    if (!changes || Object.keys(changes).length === 0) return
    setSaving(true)
    try {
      const { data } = await updateWorkspaceSettings(workspaceId, changes)
      setSaved(data)
      setDraft(automationDraftFrom(data))
      toast.add({ type: "success", title: "Workflow settings saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save the workflow settings",
        description: apiErrorMessage(err, "Nothing was changed. Try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="media-workflow-heading">
      <div>
        <div className="flex items-center gap-1.5">
          <h2 id="media-workflow-heading" className="font-heading text-lg font-semibold">
            Media &amp; workflow
          </h2>
          <HelpTip
            topic="Media & workflow"
            content={[
              "Review steps that run by themselves. Every automatic move is recorded in the task's status history.",
              "Each switch starts off — turn on the ones your agency wants. Changes apply from when you save: tasks already in the folder don't move.",
            ]}
          />
        </div>
        {!canEdit && <p className="text-xs text-muted-foreground">Only the folder&apos;s Owners and Supervisors can change these.</p>}
      </div>

      <GroupHeading
        title="Core moves"
        description={[
          "What the folder does by itself as work comes in.",
          `Always on, no switch: a new cut on a task that's with the client takes back the client link and returns the task to ${S["Đã nộp video (nội bộ)"]} (or ${S["Đã sửa feedback (khách)"]} when “Submit revised versions automatically” is on and the client asked for changes). Closed tasks are never reopened by an automation.`,
        ]}
      />
      <PolicyRow
        title="Move to review when a cut is ready"
        description={`When a new cut finishes processing, the task moves to ${S["Đã nộp video (nội bộ)"]}; tasks in a fix round wait for Confirm fix done. A cut uploaded before the editor pressed Start moves the task to ${S["Quá hạn"]} and tells a manager. Off: the task stays where it is — the uploader is still told the cut is ready.`}
        checked={draft.moveToReviewWhenReady}
        disabled={locked}
        onChange={(on) => setSwitch("moveToReviewWhenReady", on)}
      />
      <PolicyRow
        title={C2_TITLE}
        description={`When the client presses Request changes, the task moves to ${S["Đã nhận feedback (khách)"]}. Off: their notes are saved and the team is told, but the status stays. "Reopen after new feedback" needs this.`}
        checked={draft.moveOnClientChanges}
        disabled={locked}
        onChange={(on) => setSwitch("moveOnClientChanges", on)}
      />
      <PolicyRow
        title="Mark overdue and remind before deadline"
        description={`Tasks still in production after their deadline move to ${S["Quá hạn"]}, and the editor is reminded 24 hours and 1 hour before it. Tasks in review keep their status and get an overdue flag. Overdue tasks aren't counted in pending pay. Off: no automatic ${S["Quá hạn"]} and no deadline reminders.`}
        checked={draft.markOverdueAndRemind}
        disabled={locked}
        onChange={(on) => setSwitch("markOverdueAndRemind", on)}
      />

      <GroupHeading title="Optional automations" description="Extra steps for agencies that want less clicking." />
      <PolicyRow
        title="Advance parent after all outputs approved"
        description="When the last output of a parent deliverable is approved, the parent moves to client review by itself — every output goes on the client link, and the outputs' decisions are reset so the client decides each one. Only happens when the person approving last may send to the client; otherwise they're told someone else must send it."
        checked={draft.advanceParentOnOutputsApproved}
        disabled={locked}
        onChange={(on) => setSwitch("advanceParentOnOutputsApproved", on)}
      />
      <PolicyRow
        title="Reopen after new feedback"
        description={`When a client comments on a cut without pressing "Request changes", the task reopens for changes ${CLIENT_FEEDBACK_REOPEN_DELAY_MINUTES} minutes after their last comment — so related notes arrive as one round. The review page shows the time it will happen. Pressing "Request changes" still reopens it at once.`}
        checked={draft.reopenAfterClientFeedback}
        disabled={locked || reopen.greyed}
        dimmed={reopen.greyed}
        note={
          reopen.greyed
            ? `Needs "${C2_TITLE}" to be on.${reopen.inactive ? " It stays on and starts working once that switch is on." : ""}`
            : undefined
        }
        onChange={(on) => setSwitch("reopenAfterClientFeedback", on)}
      />
      <PolicyRow
        title="Submit revised versions automatically"
        description={`After changes were requested, a revised cut goes back for review by itself once it has finished processing — never while it is still uploading or processing. It does what "Confirm fix done" does (open notes on the cut are resolved, managers are told), and only for the task's editor or an Owner or Supervisor of this folder.`}
        checked={draft.autoSubmitRevisedVersions}
        disabled={locked}
        onChange={(on) => setSwitch("autoSubmitRevisedVersions", on)}
      />

      <GroupHeading title="Reminders" />
      <PolicyRow
        title={T5_TITLE}
        description="Reminds the person who is holding up a task. Choose how many days to wait for each kind of wait. Days count from when the task entered its status, or from when you turned this on, whichever is later, with one reminder each time; the status never changes."
        checked={draft.remindWhenIdle}
        disabled={locked}
        onChange={(on) => setSwitch("remindWhenIdle", on)}
      >
        {!draft.remindWhenIdle && (
          <p className="text-xs font-medium text-foreground">
            {canEdit ? `Turn on "${T5_TITLE}" to use these.` : `These only apply while "${T5_TITLE}" is on.`}
          </p>
        )}
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border" aria-label="Kinds of wait">
          {IDLE_WAITS.map((wait) => (
            <IdleWaitRow
              key={wait.daysKey}
              title={wait.title}
              description={wait.description}
              enabled={draft[wait.enabledKey]}
              days={draft[wait.daysKey]}
              {...disabledFlags(idleWaitState(draft, wait), locked)}
              onEnabledChange={(on) => setSwitch(wait.enabledKey, on)}
              onDaysChange={(text) => setDays(wait.daysKey, text)}
              onDaysBlur={() => tidyDays(wait.daysKey)}
            />
          ))}
        </ul>
      </PolicyRow>

      {onOpenTeamPermissions &&
        [
          {
            title: "Lock task status for editors",
            help: "Whether editors may move task statuses by hand is set in Team permissions.",
            on: saved.lockStatusForEditors,
          },
          {
            // Start gate — mirrored like T4; it is changed in Team permissions only.
            title: "Require Start before editors see a task",
            help: "Whether editors must press Start before they see a task's content is set in Team permissions.",
            on: saved.requireStartToView ?? false,
          },
        ].map((mirror) => (
          <Card key={mirror.title} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-semibold">{mirror.title}</p>
                <HelpTip topic={mirror.title} content={mirror.help} />
              </div>
              <p className="text-xs text-muted-foreground">{mirror.on ? "On" : "Off"}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              // Two of these sit together: the name says which setting each one is about.
              aria-label={`Open Team permissions: ${mirror.title}`}
              onClick={onOpenTeamPermissions}
            >
              Open Team permissions
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </Card>
        ))}

      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <span className="mr-auto text-xs text-muted-foreground" role="status">
              {valid ? "Unsaved changes" : "Fix the day counts to save"}
            </span>
          )}
          <Button variant="outline" disabled={!dirty || saving} onClick={() => setDraft(automationDraftFrom(saved))}>
            Cancel
          </Button>
          <Button disabled={!dirty || !valid || saving} onClick={() => void save()}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      )}
    </section>
  )
}

function disabledFlags(state: { switchDisabled: boolean; daysDisabled: boolean }, locked: boolean) {
  return { switchDisabled: locked || state.switchDisabled, daysDisabled: locked || state.daysDisabled }
}

function GroupHeading({ title, description }: { title: string; description?: string | string[] }) {
  return (
    <div className="mt-2 flex items-center gap-1.5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {description && <HelpTip topic={title} content={description} />}
    </div>
  )
}

/** One of T5's kinds of wait: its own switch, and the whole days to wait before reminding. */
function IdleWaitRow({
  title,
  description,
  enabled,
  days,
  switchDisabled,
  daysDisabled,
  onEnabledChange,
  onDaysChange,
  onDaysBlur,
}: {
  title: string
  description: string
  enabled: boolean
  days: string
  switchDisabled: boolean
  daysDisabled: boolean
  onEnabledChange: (on: boolean) => void
  onDaysChange: (text: string) => void
  onDaysBlur: () => void
}) {
  const id = useId()
  // Normally only seen while typing: leaving the field tidies the count (clampIdleDays).
  const error = idleDaysError(days)
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className={cn("flex min-w-0 flex-1 basis-48 items-center gap-1.5", switchDisabled && "opacity-70")}>
          <label htmlFor={`${id}-switch`} className="text-sm font-medium text-foreground">
            {title}
          </label>
          <HelpTip topic={title} content={description} descriptionId={`${id}-description`} />
        </div>
        <div className="flex items-center gap-3">
          <span className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", daysDisabled && "opacity-70")}>
            <span aria-hidden="true">After</span>
            <Input
              id={`${id}-days`}
              type="number"
              inputMode="numeric"
              min={IDLE_DAYS_MIN}
              max={IDLE_DAYS_MAX}
              step={1}
              className="h-8 w-16 tabular-nums"
              value={days}
              disabled={daysDisabled}
              aria-label={`${title}: days to wait before reminding`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(e) => onDaysChange(e.target.value)}
              onBlur={onDaysBlur}
            />
            <span aria-hidden="true">{days.trim() === "1" ? "day" : "days"}</span>
          </span>
          <Switch
            id={`${id}-switch`}
            checked={enabled}
            disabled={switchDisabled}
            onCheckedChange={onEnabledChange}
            aria-describedby={`${id}-description`}
          />
        </div>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}
