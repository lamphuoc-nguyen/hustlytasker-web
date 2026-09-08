"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import { TASK_TYPES } from "@/lib/constants/task"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepGeneralProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
  members: WorkspaceMemberRow[]
}

const selectTriggerClassName =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

// No editor/manager roster API yet — these two pickers stand in with a
// fixed mock list (same WorkspaceMemberRow shape AssigneePicker expects) so
// the fields are wired up and ready to swap for real rosters later.
const MOCK_EDITORS: WorkspaceMemberRow[] = [
  { userId: "mock-editor-1", role: "MEMBER", username: "leo.harrison", displayName: "Leo Harrison", avatarUrl: null },
  { userId: "mock-editor-2", role: "MEMBER", username: "ava.turner", displayName: "Ava Elizabeth Turner", avatarUrl: null },
  { userId: "mock-editor-3", role: "MEMBER", username: "rowan.elijah", displayName: "Rowan Elijah", avatarUrl: null },
]

const MOCK_MANAGERS: WorkspaceMemberRow[] = [
  { userId: "mock-manager-1", role: "ADMIN", username: "sarah.chen", displayName: "Sarah Chen", avatarUrl: null },
  { userId: "mock-manager-2", role: "ADMIN", username: "david.kim", displayName: "David Kim", avatarUrl: null },
]

export default function StepGeneral({ form, onChange, members }: StepGeneralProps) {
  const { user: currentUser } = useCurrentUser()

  return (
    <div className="flex flex-col gap-4">
      <Field label="Client ID (optional)">
        <input
          type="number"
          min={1}
          step={1}
          value={form.clientId}
          onChange={(e) => onChange({ clientId: e.target.value })}
          placeholder="No client management API yet — enter a numeric client ID"
          className={inputClassName}
        />
      </Field>

      <Field label="Editor">
        <AssigneePicker
          members={MOCK_EDITORS}
          value={form.editorId || null}
          onValueChange={(userId) => onChange({ editorId: userId ?? "" })}
          currentUserId={currentUser?.id}
          placeholder="No editor assigned"
          triggerClassName="w-full"
        />
      </Field>

      <Field label="Manager">
        <AssigneePicker
          members={MOCK_MANAGERS}
          value={form.managerId || null}
          onValueChange={(userId) => onChange({ managerId: userId ?? "" })}
          currentUserId={currentUser?.id}
          placeholder="No manager assigned"
          triggerClassName="w-full"
        />
      </Field>

      <Field label="Assignee">
        <AssigneePicker
          members={members}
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
              {TASK_TYPES.map((t) => (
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
