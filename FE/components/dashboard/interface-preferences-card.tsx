"use client"

import { useEffect, useId, useState } from "react"

import { ApiError, getUserPreferences, saveUserPreferences } from "@/lib/api"
import type { ProjectViewMode } from "@/lib/api"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"

const PAGE_DEFAULT = "default"

const VIEWS: { value: string; label: string }[] = [
  { value: PAGE_DEFAULT, label: "Whatever the page opens in" },
  { value: "list", label: "List" },
  { value: "kanban", label: "Board" },
  { value: "folders", label: "Sub projects" },
]

/**
 * VX-R02 — which view a project opens in, for this account only. A preference, not a permission: it doesn't change
 * what anyone may see, and every view stays one click away on the page itself.
 */
export default function InterfacePreferencesCard() {
  const [value, setValue] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // The select keeps the field's explanation as its description; the text itself sits in the label's help tip.
  const viewHelpId = `${useId()}-help`

  useEffect(() => {
    let cancelled = false
    getUserPreferences()
      .then(({ data }) => !cancelled && setValue(data.defaultProjectView ?? PAGE_DEFAULT))
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Couldn't load your preferences.")
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function change(next: string) {
    const previous = value
    setValue(next)
    setSaving(true)
    try {
      await saveUserPreferences(next === PAGE_DEFAULT ? null : (next as ProjectViewMode))
      toast.add({ type: "success", title: "Saved" })
    } catch (err) {
      setValue(previous)
      toast.add({
        type: "error",
        title: "Couldn't save your preference",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-1.5">
        <h2 className="font-heading text-base font-semibold">Interface</h2>
        <HelpTip topic="Interface" content="Yours only — it follows your account, not your browser." />
      </div>

      {error ? (
        <FormAlert variant="error">{error}</FormAlert>
      ) : value === null ? (
        <Skeleton className="h-9 w-56" />
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium">Default project view</span>
            <HelpTip
              topic="Default project view"
              content="The view a project page opens in. Opening a sub project link still lands in Sub projects."
              descriptionId={viewHelpId}
            />
          </div>
          <Select items={VIEWS} value={value} onValueChange={(v) => v && void change(v as string)}>
            <SelectTrigger
              className="w-full max-w-64"
              aria-label="Default project view"
              aria-describedby={viewHelpId}
              disabled={saving}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEWS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </Card>
  )
}
