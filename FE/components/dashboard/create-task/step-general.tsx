"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import { TASK_TYPES } from "@/lib/constants/task"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface AssigneeOption {
  value: string
  label: string
}

interface StepGeneralProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
  members: WorkspaceMemberRow[]
}

const selectTriggerClassName =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

export default function StepGeneral({ form, onChange, members }: StepGeneralProps) {
  const assigneeOptions: AssigneeOption[] = members.map((m) => ({
    value: m.userId,
    label: memberDisplayName(m),
  }))
  const selectedAssignee = assigneeOptions.find((o) => o.value === form.assigneeId) ?? null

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

      <Field label="Assignee">
        <Combobox
          items={assigneeOptions}
          value={selectedAssignee}
          onValueChange={(item) => onChange({ assigneeId: item?.value ?? "" })}
          isItemEqualToValue={(a: AssigneeOption, b: AssigneeOption) => a.value === b.value}
        >
          <ComboboxInput placeholder="Leave blank to the task queue" showClear />
          <ComboboxContent>
            <ComboboxEmpty>No members found.</ComboboxEmpty>
            <ComboboxList>
              {(item: AssigneeOption) => (
                <ComboboxItem key={item.value} value={item}>
                  {item.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </Field>
    </div>
  )
}
