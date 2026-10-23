"use client"

import { useId, useRef, useState } from "react"

import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { createClientContact, updateClientContact } from "@/lib/api"
import type { ClientContactChannel, ClientContactResponse } from "@/lib/api"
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { CHANNEL_ICONS } from "@/components/dashboard/client-contacts/channel-badges"
import {
  CHANNEL_LABELS,
  CONTACT_EMAIL_MAX,
  CONTACT_NAME_MAX,
  CONTACT_NOTE_MAX,
  CONTACT_PHONE_MAX,
  CONTACT_WEBHOOK_MAX,
  buildContactRequest,
  channelAvailability,
  contactFieldForCode,
  draftFromContact,
  maskedWebhookLabel,
  normalizeEmail,
  validateContactDraft,
  type ContactDraft,
  type ContactErrors,
} from "@/components/dashboard/client-contacts/contact-form"

const ALL_PROJECTS = "all"
const SELECT_TRIGGER =
  "h-9 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

/** What the dialog is for — the tip after its title, and still the dialog's accessible description. */
const CONTACT_DIALOG_HELP =
  "Someone at the client who reviews your work. HustlyTasker messages them on the channels you turn on."
const SLACK_WEBHOOK_HELP =
  "From the Incoming Webhooks app in the client's Slack. It's stored encrypted and never shown again."

/** `on`: what the channel sends (its tip). `needs`: the state line while the channel can't be turned on. */
const CHANNEL_HINTS: Record<ClientContactChannel, { on: string; needs: string }> = {
  EMAIL: { on: "Updates and their personal link by email.", needs: "Add an email address first." },
  WHATSAPP: { on: "Short updates on WhatsApp.", needs: "Add a phone number first." },
  SLACK: { on: "Updates posted to their Slack channel.", needs: "Add a Slack webhook first." },
}

export interface ContactProjectOption {
  id: number
  name: string
}

/**
 * Add or edit one client contact. The Slack webhook is write-only: a saved one shows as "Configured ••••abcd" with
 * Replace and Remove, and is never put back into the field. Each channel switch waits for its address.
 */
export function ClientContactDialog({
  open,
  onOpenChange,
  workspaceId,
  clientId,
  folderId,
  contact,
  projects,
  defaultProjectId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  /** The brand or project the directory was opened on (the API path). */
  clientId: number
  folderId?: string | null
  /** null = a new contact. */
  contact: ClientContactResponse | null
  /** The brand's projects, for "Hears about"; empty hides the choice. */
  projects: ContactProjectOption[]
  /** A new contact's scope: the project page's own project, or null for the whole brand. */
  defaultProjectId: number | null
  onSaved: (contact: ClientContactResponse, isNew: boolean) => void
}) {
  const id = useId()
  // The dialog opens on the Name field (the (?) in its header would otherwise take the first focus).
  const nameRef = useRef<HTMLInputElement>(null)
  const isNew = contact === null
  const savedConfigured = contact?.slackWebhookConfigured ?? false
  const [draft, setDraft] = useState<ContactDraft>(() => draftFromContact(contact, defaultProjectId))
  const [errors, setErrors] = useState<ContactErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // A fresh form every time the dialog opens (or opens on another contact) — adjusted during render.
  const openedFor = open ? contact?.id ?? "new" : null
  const [seenFor, setSeenFor] = useState(openedFor)
  if (openedFor !== seenFor) {
    setSeenFor(openedFor)
    if (openedFor !== null) {
      setDraft(draftFromContact(contact, defaultProjectId))
      setErrors({})
      setFormError(null)
    }
  }

  const available = channelAvailability(draft, savedConfigured)
  const emailStillUnsubscribed =
    !!contact?.emailUnsubscribed && contact.email !== null && normalizeEmail(draft.email) === contact.email

  function update(patch: Partial<ContactDraft>, clear: (keyof ContactErrors)[] = []) {
    setDraft((prev) => ({ ...prev, ...patch }))
    if (clear.length > 0) {
      setErrors((prev) => {
        const next = { ...prev }
        for (const key of clear) delete next[key]
        return next
      })
    }
  }

  const projectItems = [
    { value: ALL_PROJECTS, label: "All projects" },
    ...projects.map((p) => ({ value: String(p.id), label: p.name })),
    ...(draft.projectId !== null && !projects.some((p) => p.id === draft.projectId)
      ? [{ value: String(draft.projectId), label: "Another project" }]
      : []),
  ]

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const found = validateContactDraft(draft)
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) return
    setSaving(true)
    try {
      const payload = buildContactRequest(draft, savedConfigured, isNew)
      const { data } = contact
        ? await updateClientContact(workspaceId, clientId, contact.id, payload, folderId)
        : await createClientContact(workspaceId, clientId, payload, folderId)
      toast.add({ type: "success", title: isNew ? `${data.name} added` : "Contact saved" })
      onSaved(data, isNew)
      onOpenChange(false)
    } catch (err) {
      const message = apiErrorMessage(err, "Couldn't save the contact. Please try again.")
      const field = contactFieldForCode(apiErrorCode(err))
      if (field) setErrors((prev) => ({ ...prev, [field]: message }))
      else setFormError(message)
    } finally {
      setSaving(false)
    }
  }

  const describedBy = (field: keyof ContactErrors, hint?: string) =>
    [hint, errors[field] ? `${id}-${field}-error` : null].filter(Boolean).join(" ") || undefined

  const webhookInput = draft.slackMode === "replace" || !savedConfigured

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent forceBackdrop initialFocus={nameRef} className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{isNew ? "Add contact" : "Edit contact"}</DialogTitle>
            <HelpTip label="About client contacts" content={CONTACT_DIALOG_HELP} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{CONTACT_DIALOG_HELP}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>
              Name <span className="text-destructive">*</span>
            </FieldLabel>
            <Input
              ref={nameRef}
              id={`${id}-name`}
              autoFocus
              required
              maxLength={CONTACT_NAME_MAX}
              autoComplete="off"
              value={draft.name}
              aria-invalid={!!errors.name}
              aria-describedby={describedBy("name")}
              onChange={(e) => update({ name: e.target.value }, ["name"])}
              placeholder="e.g. Linh Tran"
            />
            {errors.name && <FieldError id={`${id}-name-error`}>{errors.name}</FieldError>}
          </Field>

          <Field>
            <FieldLabel htmlFor={`${id}-email`}>Email</FieldLabel>
            <Input
              id={`${id}-email`}
              type="email"
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
              maxLength={CONTACT_EMAIL_MAX}
              value={draft.email}
              aria-invalid={!!errors.email}
              aria-describedby={describedBy("email")}
              onChange={(e) => update({ email: e.target.value }, ["email", "channels"])}
              placeholder="name@client.com"
            />
            {errors.email && <FieldError id={`${id}-email-error`}>{errors.email}</FieldError>}
          </Field>

          <Field>
            <div className="flex items-center gap-1.5">
              <FieldLabel htmlFor={`${id}-phone`}>Phone (WhatsApp)</FieldLabel>
              <HelpTip
                topic="Phone (WhatsApp)"
                content="International format with the country code, e.g. +84 ..."
                descriptionId={`${id}-phone-hint`}
              />
            </div>
            <Input
              id={`${id}-phone`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={CONTACT_PHONE_MAX}
              value={draft.phone}
              aria-invalid={!!errors.phone}
              aria-describedby={describedBy("phone", `${id}-phone-hint`)}
              onChange={(e) => update({ phone: e.target.value }, ["phone", "channels"])}
              placeholder="+84 90 123 4567"
            />
            {errors.phone && <FieldError id={`${id}-phone-error`}>{errors.phone}</FieldError>}
          </Field>

          <Field>
            <div className="flex items-center gap-1.5">
              {webhookInput ? (
                <FieldLabel htmlFor={`${id}-slack`}>Slack incoming webhook</FieldLabel>
              ) : (
                <span id={`${id}-slack-label`} className="text-[13px] font-medium text-foreground">
                  Slack incoming webhook
                </span>
              )}
              <HelpTip topic="Slack incoming webhook" content={SLACK_WEBHOOK_HELP} descriptionId={`${id}-slack-hint`} />
            </div>
            {webhookInput ? (
              <div className="flex items-center gap-2">
                <Input
                  id={`${id}-slack`}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={CONTACT_WEBHOOK_MAX}
                  value={draft.slackWebhookUrl}
                  aria-invalid={!!errors.slack}
                  aria-describedby={describedBy("slack", `${id}-slack-hint`)}
                  onChange={(e) => update({ slackWebhookUrl: e.target.value, slackMode: "replace" }, ["slack", "channels"])}
                  placeholder="https://hooks.slack.com/services/..."
                />
                {savedConfigured && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => update({ slackMode: "keep", slackWebhookUrl: "" }, ["slack"])}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            ) : (
              <div
                role="group"
                aria-labelledby={`${id}-slack-label`}
                className="flex min-h-9 flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-1"
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 text-sm",
                    draft.slackMode === "remove" ? "text-muted-foreground line-through" : "text-foreground"
                  )}
                >
                  {maskedWebhookLabel(contact?.slackWebhookLast4 ?? null)}
                </span>
                {draft.slackMode === "remove" ? (
                  <Button type="button" variant="ghost" size="xs" onClick={() => update({ slackMode: "keep" })}>
                    Undo
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => update({ slackMode: "replace", slackWebhookUrl: "" })}
                    >
                      Replace
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-destructive"
                      onClick={() => update({ slackMode: "remove", slackWebhookUrl: "" }, ["channels"])}
                    >
                      Remove
                    </Button>
                  </>
                )}
              </div>
            )}
            {draft.slackMode === "remove" && savedConfigured && (
              <FieldDescription>The webhook is removed when you save.</FieldDescription>
            )}
            {errors.slack && <FieldError id={`${id}-slack-error`}>{errors.slack}</FieldError>}
          </Field>

          <fieldset className="flex flex-col gap-1.5" aria-describedby={errors.channels ? `${id}-channels-error` : undefined}>
            <legend className="mb-1.5 text-[13px] font-medium text-foreground">Send updates by</legend>
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {(["EMAIL", "WHATSAPP", "SLACK"] as const).map((channel) => {
                const key = channel === "EMAIL" ? "emailEnabled" : channel === "WHATSAPP" ? "whatsappEnabled" : "slackEnabled"
                const canTurnOn = available[channel]
                const checked = draft[key] && canTurnOn
                const Icon = CHANNEL_ICONS[channel]
                const switchId = `${id}-channel-${channel}`
                // What the channel sends is in its tip; only a state worth acting on stays printed.
                const state =
                  channel === "EMAIL" && emailStillUnsubscribed
                    ? "This address unsubscribed from client emails, so nothing is emailed to it."
                    : canTurnOn
                      ? null
                      : CHANNEL_HINTS[channel].needs
                return (
                  // The whole row toggles: the label stretches over it, and the (?) sits above the stretch.
                  <div key={channel} className="relative flex items-center justify-between gap-4 px-3 py-2.5">
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex items-center gap-1.5">
                        <label
                          htmlFor={switchId}
                          className={cn(
                            "flex items-center gap-1.5 text-sm font-medium after:absolute after:inset-0",
                            canTurnOn ? "cursor-pointer text-foreground" : "cursor-not-allowed text-muted-foreground"
                          )}
                        >
                          <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                          {CHANNEL_LABELS[channel]}
                        </label>
                        <HelpTip
                          topic={CHANNEL_LABELS[channel]}
                          content={CHANNEL_HINTS[channel].on}
                          descriptionId={`${switchId}-help`}
                          className="z-10"
                        />
                      </span>
                      {state && (
                        <span id={`${switchId}-state`} className="text-xs text-muted-foreground">
                          {state}
                        </span>
                      )}
                    </span>
                    <Switch
                      id={switchId}
                      checked={checked}
                      disabled={!canTurnOn}
                      aria-describedby={state ? `${switchId}-help ${switchId}-state` : `${switchId}-help`}
                      onCheckedChange={(next) => update({ [key]: next } as Partial<ContactDraft>, ["channels"])}
                    />
                  </div>
                )
              })}
            </div>
            {errors.channels && <FieldError id={`${id}-channels-error`}>{errors.channels}</FieldError>}
          </fieldset>

          {!folderId && projectItems.length > 1 && (
            <Field>
              <div className="flex items-center gap-1.5">
                <FieldLabel htmlFor={`${id}-project`}>Hears about</FieldLabel>
                <HelpTip
                  topic="Hears about"
                  content="Pick a project to keep them to that project's tasks."
                  descriptionId={`${id}-project-hint`}
                />
              </div>
              <Select
                items={projectItems}
                value={draft.projectId === null ? ALL_PROJECTS : String(draft.projectId)}
                onValueChange={(v) => update({ projectId: !v || v === ALL_PROJECTS ? null : Number(v) }, ["project"])}
              >
                <SelectTrigger
                  id={`${id}-project`}
                  className={SELECT_TRIGGER}
                  aria-invalid={!!errors.project}
                  aria-describedby={describedBy("project", `${id}-project-hint`)}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  {projectItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.project && <FieldError id={`${id}-project-error`}>{errors.project}</FieldError>}
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor={`${id}-note`}>Note</FieldLabel>
            <textarea
              id={`${id}-note`}
              rows={2}
              maxLength={CONTACT_NOTE_MAX}
              value={draft.note}
              aria-invalid={!!errors.note}
              aria-describedby={describedBy("note")}
              onChange={(e) => update({ note: e.target.value }, ["note"])}
              placeholder="Role, time zone, who to ask first..."
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            />
            {errors.note && <FieldError id={`${id}-note-error`}>{errors.note}</FieldError>}
          </Field>

          {formError && <FormAlert variant="error">{formError}</FormAlert>}

          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner className="size-3.5" />}
              {isNew ? "Add contact" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
