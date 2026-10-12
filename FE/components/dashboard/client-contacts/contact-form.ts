import type { ClientContactChannel, ClientContactRequest, ClientContactResponse } from "@/lib/api"

/**
 * The contact form's rules, kept pure so they can be tested. They mirror the backend's `ClientAddresses` (W5-C) so
 * the form can say what's wrong before the round trip; the server still decides (errors 1581-1585).
 */

export const CONTACT_NAME_MAX = 120
export const CONTACT_EMAIL_MAX = 254
export const CONTACT_PHONE_MAX = 32
export const CONTACT_WEBHOOK_MAX = 300
export const CONTACT_NOTE_MAX = 1000
/** POST /tasks/{id}/client-invites takes at most this many contacts per call. */
export const INVITE_BATCH_MAX = 20

/** Spaces, dots, dashes and brackets people type inside a phone number. */
const PHONE_DECORATION = /[\s.\-()]/g
/** E.164: '+', a non-zero country digit, 7-15 digits in all. */
const E164 = /^\+[1-9][0-9]{6,14}$/
/** Plain local@domain.tld — enough to catch typos, same as the server. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
/** https, host exactly hooks.slack.com, no user info, port, query or fragment, path /services/T../B../secret. */
const SLACK_WEBHOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/

/** "+84 90-123 (4567)" -> "+84901234567"; null when blank or not E.164 after that. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null
  const compact = raw.trim().replace(PHONE_DECORATION, "")
  return E164.test(compact) ? compact : null
}

/** Trimmed and lower-cased; null when blank or not an email. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null
  const email = raw.trim().toLowerCase()
  return email.length <= CONTACT_EMAIL_MAX && EMAIL.test(email) ? email : null
}

/** Only a Slack incoming webhook (https://hooks.slack.com/services/...) is accepted — the server posts to it. */
export function isSlackWebhookUrl(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return false
  const url = raw.trim()
  return url.length <= CONTACT_WEBHOOK_MAX && SLACK_WEBHOOK.test(url)
}

/**
 * The webhook is write-only: the form never holds the saved secret.
 * - `keep`: leave the saved webhook as it is (sent as null).
 * - `replace`: use what was typed in `slackWebhookUrl` (blank = none for a new contact, keep for a saved one).
 * - `remove`: delete the saved webhook (sent as "").
 */
export type SlackWebhookMode = "keep" | "replace" | "remove"

export interface ContactDraft {
  name: string
  email: string
  phone: string
  slackWebhookUrl: string
  slackMode: SlackWebhookMode
  emailEnabled: boolean
  whatsappEnabled: boolean
  slackEnabled: boolean
  /** null = the whole brand. */
  projectId: number | null
  note: string
}

export type ContactField = "name" | "email" | "phone" | "slack" | "channels" | "project" | "note"
export type ContactErrors = Partial<Record<ContactField, string>>

/** A fresh draft for "Add contact", or the saved contact's details for "Edit" (never its webhook). */
export function draftFromContact(contact: ClientContactResponse | null, defaultProjectId: number | null): ContactDraft {
  if (!contact) {
    return {
      name: "",
      email: "",
      phone: "",
      slackWebhookUrl: "",
      slackMode: "replace",
      emailEnabled: false,
      whatsappEnabled: false,
      slackEnabled: false,
      projectId: defaultProjectId,
      note: "",
    }
  }
  return {
    name: contact.name,
    email: contact.email ?? "",
    phone: contact.phoneE164 ?? "",
    slackWebhookUrl: "",
    slackMode: contact.slackWebhookConfigured ? "keep" : "replace",
    emailEnabled: contact.emailEnabled,
    whatsappEnabled: contact.whatsappEnabled,
    slackEnabled: contact.slackEnabled,
    projectId: contact.projectId,
    note: contact.note ?? "",
  }
}

/** Whether the draft will still have a Slack webhook after saving. */
export function hasSlackWebhook(draft: ContactDraft, savedConfigured: boolean): boolean {
  if (draft.slackMode === "remove") return false
  if (draft.slackMode === "keep") return savedConfigured
  return draft.slackWebhookUrl.trim() !== "" || savedConfigured
}

/**
 * Which channel toggles can be switched on: each needs its address first. A toggle whose address was cleared stays
 * off, and is sent off.
 */
export function channelAvailability(
  draft: ContactDraft,
  savedConfigured: boolean,
): Record<ClientContactChannel, boolean> {
  return {
    EMAIL: draft.email.trim() !== "",
    WHATSAPP: draft.phone.trim() !== "",
    SLACK: hasSlackWebhook(draft, savedConfigured),
  }
}

/** The toggles as they will be saved: on only when switched on and the address is there. */
export function effectiveToggles(
  draft: ContactDraft,
  savedConfigured: boolean,
): Record<ClientContactChannel, boolean> {
  const available = channelAvailability(draft, savedConfigured)
  return {
    EMAIL: draft.emailEnabled && available.EMAIL,
    WHATSAPP: draft.whatsappEnabled && available.WHATSAPP,
    SLACK: draft.slackEnabled && available.SLACK,
  }
}

/** Field errors in plain English; empty when the draft can be sent. */
export function validateContactDraft(draft: ContactDraft): ContactErrors {
  const errors: ContactErrors = {}
  const name = draft.name.trim()
  if (!name) errors.name = "Enter a name."
  else if (name.length > CONTACT_NAME_MAX) errors.name = `Keep the name under ${CONTACT_NAME_MAX} characters.`
  if (draft.email.trim() && !normalizeEmail(draft.email)) errors.email = "Enter a valid email address."
  if (draft.phone.trim()) {
    if (draft.phone.trim().length > CONTACT_PHONE_MAX || !normalizePhone(draft.phone)) {
      errors.phone = "Use international format with the country code, e.g. +84 90 123 4567."
    }
  }
  if (draft.slackMode === "replace" && draft.slackWebhookUrl.trim() && !isSlackWebhookUrl(draft.slackWebhookUrl)) {
    errors.slack = "Use a Slack incoming webhook URL (https://hooks.slack.com/services/...)."
  }
  if (draft.note.trim().length > CONTACT_NOTE_MAX) errors.note = `Keep the note under ${CONTACT_NOTE_MAX} characters.`
  return errors
}

/**
 * The request body. New contact: a blank webhook is null. Saved contact: `keep` (or a blank `replace`) is null so the
 * server keeps the stored webhook, `remove` is "".
 */
export function buildContactRequest(
  draft: ContactDraft,
  savedConfigured: boolean,
  isNew: boolean,
): ClientContactRequest {
  const toggles = effectiveToggles(draft, savedConfigured)
  const typed = draft.slackWebhookUrl.trim()
  let slackWebhookUrl: string | null
  if (draft.slackMode === "remove") slackWebhookUrl = isNew ? null : ""
  else if (draft.slackMode === "replace" && typed) slackWebhookUrl = typed
  else slackWebhookUrl = null
  const note = draft.note.trim()
  return {
    name: draft.name.trim(),
    email: draft.email.trim() || null,
    phone: draft.phone.trim() || null,
    slackWebhookUrl,
    projectId: draft.projectId,
    emailEnabled: toggles.EMAIL,
    whatsappEnabled: toggles.WHATSAPP,
    slackEnabled: toggles.SLACK,
    note: note || null,
  }
}

/** Backend error codes that belong to one field of the form (the rest show above the buttons). */
const FIELD_BY_CODE: Record<number, ContactField> = {
  1581: "email",
  1582: "phone",
  1583: "slack",
  1584: "channels",
  1585: "project",
}

export function contactFieldForCode(code: number | undefined): ContactField | null {
  return code !== undefined ? FIELD_BY_CODE[code] ?? null : null
}

/** The channels a saved contact will actually be reached on: switched on, with an address, email not unsubscribed. */
export function liveChannels(contact: ClientContactResponse): ClientContactChannel[] {
  const channels: ClientContactChannel[] = []
  if (contact.emailEnabled && contact.email && !contact.emailUnsubscribed) channels.push("EMAIL")
  if (contact.whatsappEnabled && contact.phoneE164) channels.push("WHATSAPP")
  if (contact.slackEnabled && contact.slackWebhookConfigured) channels.push("SLACK")
  return channels
}

export const CHANNEL_LABELS: Record<ClientContactChannel, string> = {
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  SLACK: "Slack",
}

/** "Configured ••••abcd" — the only trace of a saved webhook the browser ever gets. */
export function maskedWebhookLabel(last4: string | null): string {
  return last4 ? `Configured ••••${last4}` : "Configured"
}
