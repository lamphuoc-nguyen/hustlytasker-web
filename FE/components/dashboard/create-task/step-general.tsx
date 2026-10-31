"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import ClientPicker from "@/components/dashboard/create-task/client-picker"
import { Field } from "@/components/dashboard/create-task/field"
import CreateTaskPeriodField from "@/components/dashboard/create-task/period-field"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import { canManageWorkspace } from "@/lib/access"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import { cn } from "@/lib/utils"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import type { ClientResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepGeneralProps {
  /** Whose payroll periods the Period field lists. */
  workspaceId: string | null
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
  members: WorkspaceMemberRow[]
  clients: ClientResponse[]
  clientsLoading: boolean
  clientsError: string | null
  /** "Brands / Northstar / September campaign" when the dialog was opened inside a project. */
  scopeLabel?: string
  /** The Period field may offer "Create period" (workspace and team admin — `canWritePayroll`). */
  canCreatePeriod?: boolean
}

const selectTriggerClassName =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

export default function StepGeneral({
  workspaceId,
  form,
  onChange,
  members,
  clients,
  clientsLoading,
  clientsError,
  scopeLabel,
  canCreatePeriod = false,
}: StepGeneralProps) {
  const { user: currentUser } = useCurrentUser()
  // Managers are the workspace's OWNERs and ADMINs, out of the same roster the Editor picker uses.
  const managers = members.filter((m) => canManageWorkspace(m.role))

  return (
    <div className="flex flex-col gap-4">
      {/* Switchable here too: a board column's "Add task" opens straight on Media. */}
      <div role="radiogroup" aria-label="Task type" className="grid grid-cols-3 gap-1.5">
        {TASK_KIND_OPTIONS.map(({ kind, label, icon: Icon }) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={form.kind === kind}
            onClick={() => {
              if (form.kind === kind) return
              const types = taskKindOption(kind).types
              onChange({ kind, taskType: types.includes(form.taskType) ? form.taskType : types[0] })
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
              form.kind === kind
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Icon className="size-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      <Field
        label={scopeLabel ? "Project" : "Project (optional)"}
        tip={
          scopeLabel
            ? undefined
            : { topic: "Project", content: "Choose the project this task belongs to — nothing is picked for you here." }
        }
      >
        {/* Where the task lands, when the dialog was opened inside a project: a value, so it stays in view. */}
        {scopeLabel && <p className="-mt-1 mb-1.5 text-xs text-muted-foreground">Creating in {scopeLabel}.</p>}
        <ClientPicker
          clients={clients}
          loading={clientsLoading}
          error={clientsError}
          value={form.client}
          onValueChange={(client) => onChange({ client })}
          placeholder="No client"
          triggerClassName="w-full"
        />
      </Field>

      <Field label="Manager">
        <AssigneePicker
          members={managers}
          value={form.managerId || null}
          onValueChange={(userId) => onChange({ managerId: userId ?? "" })}
          currentUserId={currentUser?.id}
          // Nothing picked = the creator manages the task (the server's default, [ADD-11] a).
          placeholder="You (default)"
          triggerClassName="w-full"
        />
      </Field>

      <CreateTaskPeriodField
        workspaceId={workspaceId}
        value={form.payrollPeriodId}
        onChange={(payrollPeriodId) => onChange({ payrollPeriodId })}
        canCreate={canCreatePeriod}
      />

      <Field label="Editor">
        <AssigneePicker
          members={members}
          agencyFolderId={workspaceId}
          value={form.assigneeId || null}
          onValueChange={(userId) => onChange({ assigneeId: userId ?? "" })}
          currentUserId={currentUser?.id}
          placeholder="Leave blank to the task queue"
          triggerClassName="w-full"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Task Type">
          <Select value={form.taskType} onValueChange={(v) => onChange({ taskType: v ?? "" })}>
            <SelectTrigger className={selectTriggerClassName}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {taskKindOption(form.kind).types.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Deadline">
          <DatePickerField value={form.deadline} onChange={(deadline) => onChange({ deadline })} />
        </Field>
      </div>
    </div>
  )
}
