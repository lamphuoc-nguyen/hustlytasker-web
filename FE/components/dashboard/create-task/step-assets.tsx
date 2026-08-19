"use client"

import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"

interface StepAssetsProps {
  form: CreateTaskFormData
  onChange: (patch: Partial<CreateTaskFormData>) => void
}

export default function StepAssets({ form, onChange }: StepAssetsProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Raw footage">
          <input
            value={form.rawFootage}
            onChange={(e) => onChange({ rawFootage: e.target.value })}
            placeholder="Paste raw footage link"
            className={inputClassName}
          />
        </Field>
        <Field label="Collect file">
          <input
            value={form.collectedFile}
            onChange={(e) => onChange({ collectedFile: e.target.value })}
            placeholder="Paste collect file link"
            className={inputClassName}
          />
        </Field>
        <Field label="B-rolls">
          <input
            value={form.bRolls}
            onChange={(e) => onChange({ bRolls: e.target.value })}
            placeholder="Paste B-roll link"
            className={inputClassName}
          />
        </Field>
        <Field label="References">
          <input
            value={form.references}
            onChange={(e) => onChange({ references: e.target.value })}
            placeholder="Paste references link"
            className={inputClassName}
          />
        </Field>
        <Field label="Submit file">
          <input
            value={form.submission}
            onChange={(e) => onChange({ submission: e.target.value })}
            placeholder="Paste submit location"
            className={inputClassName}
          />
        </Field>
        <Field label="Script">
          <input
            value={form.script}
            onChange={(e) => onChange({ script: e.target.value })}
            placeholder="Paste script"
            className={inputClassName}
          />
        </Field>
      </div>

      <Field label="Notes">
        <NotesEditor value={form.notes} onChange={(html) => onChange({ notes: html })} />
      </Field>
    </div>
  )
}
