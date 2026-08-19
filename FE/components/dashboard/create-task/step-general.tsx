"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import { mockAssignees, mockClients, TASK_TYPES } from "@/lib/mock/create-task"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepGeneralProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
}

const selectTriggerClassName =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

export default function StepGeneral({ form, onChange }: StepGeneralProps) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Client">
        <Select
          items={mockClients.map((c) => ({ value: c.id, label: c.name }))}
          value={form.clientId}
          onValueChange={(v) => onChange({ clientId: v ?? "" })}
        >
          <SelectTrigger className={selectTriggerClassName}>
            <SelectValue placeholder="Select client" />
          </SelectTrigger>
          <SelectContent>
            {mockClients.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
          <input
            type="date"
            value={form.deadline}
            onChange={(e) => onChange({ deadline: e.target.value })}
            className={inputClassName}
          />
        </Field>
      </div>

      <Field label="Assignee">
        <Select
          items={mockAssignees.map((a) => ({ value: a.id, label: a.name }))}
          value={form.assigneeId}
          onValueChange={(v) => onChange({ assigneeId: v ?? "" })}
        >
          <SelectTrigger className={selectTriggerClassName}>
            <SelectValue placeholder="Leave blank to the task queue" />
          </SelectTrigger>
          <SelectContent>
            {mockAssignees.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  )
}
