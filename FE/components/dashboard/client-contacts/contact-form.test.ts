import { describe, expect, it } from "vitest"

import type { ClientContactResponse } from "@/lib/api"
import {
  buildContactRequest,
  channelAvailability,
  contactFieldForCode,
  draftFromContact,
  effectiveToggles,
  hasSlackWebhook,
  isSlackWebhookUrl,
  liveChannels,
  maskedWebhookLabel,
  normalizeEmail,
  normalizePhone,
  validateContactDraft,
  type ContactDraft,
} from "./contact-form"

const WEBHOOK = "https://hooks.slack.com/services/T0001/B0002/abcDEF123"

function contact(overrides: Partial<ClientContactResponse> = {}): ClientContactResponse {
  return {
    id: "c1",
    clientId: 7,
    projectId: null,
    name: "Linh Tran",
    email: "linh@client.com",
    phoneE164: "+84901234567",
    slackWebhookConfigured: true,
    slackWebhookLast4: "F123",
    emailEnabled: true,
    whatsappEnabled: true,
    slackEnabled: true,
    emailUnsubscribed: false,
    note: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    archivedAt: null,
    ...overrides,
  }
}

function draft(overrides: Partial<ContactDraft> = {}): ContactDraft {
  return { ...draftFromContact(null, null), name: "Linh", ...overrides }
}

describe("normalizePhone", () => {
  it.each([
    ["+84 90 123 4567", "+84901234567"],
    ["+84-90-123-4567", "+84901234567"],
    ["+1 (415) 555.0123", "+14155550123"],
    ["  +447700900123  ", "+447700900123"],
  ])("accepts %s as %s", (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected)
  })

  it.each(["0901234567", "84901234567", "+0901234567", "+84 abc", "+123456", "+1234567890123456", "", "   "])(
    "rejects %s",
    (raw) => {
      expect(normalizePhone(raw)).toBeNull()
    }
  )
})

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Linh@Client.COM ")).toBe("linh@client.com")
  })

  it.each(["linh", "linh@client", "linh @client.com", "a@b@c.com", ""])("rejects %s", (raw) => {
    expect(normalizeEmail(raw)).toBeNull()
  })
})

describe("isSlackWebhookUrl", () => {
  it("accepts an incoming webhook", () => {
    expect(isSlackWebhookUrl(WEBHOOK)).toBe(true)
    expect(isSlackWebhookUrl(`  ${WEBHOOK}  `)).toBe(true)
  })

  it.each([
    "http://hooks.slack.com/services/T0001/B0002/abc",
    "https://hooks.slack.com:443/services/T0001/B0002/abc",
    "https://user@hooks.slack.com/services/T0001/B0002/abc",
    "https://hooks.slack.com/services/T0001/B0002/abc?x=1",
    "https://hooks.slack.com/services/T0001/B0002/abc#x",
    "https://hooks.slack.com.evil.com/services/T0001/B0002/abc",
    "https://evil.com/services/T0001/B0002/abc",
    "https://hooks.slack.com/services/T0001/B0002",
    "https://hooks.slack.com/workflows/T0001/B0002/abc",
    "",
  ])("rejects %s", (raw) => {
    expect(isSlackWebhookUrl(raw)).toBe(false)
  })

  it("rejects one over 300 characters", () => {
    expect(isSlackWebhookUrl(`https://hooks.slack.com/services/T/B/${"a".repeat(300)}`)).toBe(false)
  })
})

describe("channel toggles", () => {
  it("are each disabled until their address is filled", () => {
    expect(channelAvailability(draft(), false)).toEqual({ EMAIL: false, WHATSAPP: false, SLACK: false })
    expect(
      channelAvailability(draft({ email: "a@b.co", phone: "+84901234567", slackWebhookUrl: WEBHOOK }), false)
    ).toEqual({ EMAIL: true, WHATSAPP: true, SLACK: true })
  })

  it("keep a saved webhook available until it is removed", () => {
    const saved = draftFromContact(contact(), null)
    expect(saved.slackMode).toBe("keep")
    expect(saved.slackWebhookUrl).toBe("")
    expect(hasSlackWebhook(saved, true)).toBe(true)
    expect(hasSlackWebhook({ ...saved, slackMode: "replace", slackWebhookUrl: "" }, true)).toBe(true)
    expect(hasSlackWebhook({ ...saved, slackMode: "remove" }, true)).toBe(false)
  })

  it("are saved off when the address was cleared", () => {
    const d = draft({ emailEnabled: true, whatsappEnabled: true, slackEnabled: true, email: "", phone: "+84901234567" })
    expect(effectiveToggles(d, false)).toEqual({ EMAIL: false, WHATSAPP: true, SLACK: false })
  })
})

describe("validateContactDraft", () => {
  it("needs a name", () => {
    expect(validateContactDraft(draft({ name: "   " })).name).toBeDefined()
    expect(validateContactDraft(draft())).toEqual({})
  })

  it("flags a bad email, phone and webhook", () => {
    const errors = validateContactDraft(
      draft({ email: "nope", phone: "0901234567", slackWebhookUrl: "https://example.com/hook" })
    )
    expect(Object.keys(errors).sort()).toEqual(["email", "phone", "slack"])
  })

  it("ignores the webhook field while a saved webhook is kept", () => {
    expect(validateContactDraft(draft({ slackMode: "keep", slackWebhookUrl: "junk" }))).toEqual({})
  })
})

describe("buildContactRequest", () => {
  it("sends a new contact's blanks as null and only toggles that have an address", () => {
    const body = buildContactRequest(
      draft({ name: " Linh ", email: " linh@client.com ", emailEnabled: true, whatsappEnabled: true }),
      false,
      true
    )
    expect(body).toEqual({
      name: "Linh",
      email: "linh@client.com",
      phone: null,
      slackWebhookUrl: null,
      projectId: null,
      emailEnabled: true,
      whatsappEnabled: false,
      slackEnabled: false,
      note: null,
    })
  })

  it("keeps, replaces or removes a saved webhook", () => {
    const saved = draftFromContact(contact(), null)
    expect(buildContactRequest(saved, true, false).slackWebhookUrl).toBeNull()
    expect(buildContactRequest({ ...saved, slackMode: "replace", slackWebhookUrl: "" }, true, false).slackWebhookUrl).toBeNull()
    expect(
      buildContactRequest({ ...saved, slackMode: "replace", slackWebhookUrl: ` ${WEBHOOK} ` }, true, false).slackWebhookUrl
    ).toBe(WEBHOOK)
    const removed = buildContactRequest({ ...saved, slackMode: "remove" }, true, false)
    expect(removed.slackWebhookUrl).toBe("")
    expect(removed.slackEnabled).toBe(false)
  })
})

describe("helpers", () => {
  it("maps field errors from backend codes", () => {
    expect(contactFieldForCode(1582)).toBe("phone")
    expect(contactFieldForCode(1584)).toBe("channels")
    expect(contactFieldForCode(1580)).toBeNull()
    expect(contactFieldForCode(undefined)).toBeNull()
  })

  it("lists only channels that will reach the person", () => {
    expect(liveChannels(contact())).toEqual(["EMAIL", "WHATSAPP", "SLACK"])
    expect(liveChannels(contact({ emailUnsubscribed: true, slackWebhookConfigured: false }))).toEqual(["WHATSAPP"])
    expect(liveChannels(contact({ emailEnabled: false, whatsappEnabled: false, slackEnabled: false }))).toEqual([])
  })

  it("masks the webhook", () => {
    expect(maskedWebhookLabel("abcd")).toBe("Configured ••••abcd")
    expect(maskedWebhookLabel(null)).toBe("Configured")
  })
})
