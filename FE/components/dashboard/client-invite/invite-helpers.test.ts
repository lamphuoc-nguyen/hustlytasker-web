import { describe, expect, it } from "vitest"

import type { ClientContactResponse, ClientInviteResponse } from "@/lib/api"
import {
  INVITE_STATUS_LABELS,
  inviteCandidates,
  invitesSentTitle,
  isLiveInvite,
  mergeInvites,
  taskClientScope,
} from "./invite-helpers"

function contact(id: string, name: string, overrides: Partial<ClientContactResponse> = {}): ClientContactResponse {
  return {
    id,
    clientId: 1,
    projectId: null,
    name,
    email: `${id}@client.com`,
    phoneE164: null,
    slackWebhookConfigured: false,
    slackWebhookLast4: null,
    emailEnabled: true,
    whatsappEnabled: false,
    slackEnabled: false,
    emailUnsubscribed: false,
    note: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    archivedAt: null,
    ...overrides,
  }
}

function invite(id: string, contactId: string, status: ClientInviteResponse["status"]): ClientInviteResponse {
  return {
    id,
    taskId: "t1",
    contactId,
    contactName: contactId,
    contactProjectId: null,
    channels: ["EMAIL"],
    status,
    reused: null,
    createdById: "u1",
    createdAt: "2026-10-01T00:00:00Z",
    lastOpenedAt: null,
    revokedAt: null,
  }
}

describe("invite status", () => {
  it("is live while the link works", () => {
    expect(isLiveInvite(invite("i", "c", "ACTIVE"))).toBe(true)
    expect(isLiveInvite(invite("i", "c", "OPENED"))).toBe(true)
    expect(isLiveInvite(invite("i", "c", "REVOKED"))).toBe(false)
    expect(isLiveInvite(invite("i", "c", "CONTACT_ARCHIVED"))).toBe(false)
  })

  it("has plain labels", () => {
    expect(INVITE_STATUS_LABELS.ACTIVE).toBe("Not opened")
    expect(INVITE_STATUS_LABELS.OPENED).toBe("Opened")
    expect(INVITE_STATUS_LABELS.REVOKED).toBe("Revoked")
  })
})

describe("inviteCandidates", () => {
  it("leaves out archived contacts and those already invited, A to Z", () => {
    const contacts = [
      contact("c3", "zoe"),
      contact("c1", "Anna"),
      contact("c2", "Bao", { archivedAt: "2026-10-02T00:00:00Z" }),
      contact("c4", "Minh"),
    ]
    const candidates = inviteCandidates(contacts, [invite("i1", "c4", "OPENED")])
    expect(candidates.map((c) => c.contact.name)).toEqual(["Anna", "zoe"])
  })

  it("offers a revoked contact again", () => {
    const candidates = inviteCandidates([contact("c1", "Anna")], [invite("i1", "c1", "REVOKED")])
    expect(candidates).toHaveLength(1)
  })

  it("can't pick someone no channel reaches", () => {
    const [unreachable] = inviteCandidates([contact("c1", "Anna", { emailUnsubscribed: true })], [])
    expect(unreachable.selectable).toBe(false)
    expect(unreachable.channels).toEqual([])
  })
})

describe("mergeInvites", () => {
  it("replaces a reused invite and appends new ones", () => {
    const current = [invite("i1", "c1", "ACTIVE"), invite("i2", "c2", "REVOKED")]
    const merged = mergeInvites(current, [{ ...invite("i1", "c1", "OPENED"), reused: true }, invite("i3", "c3", "ACTIVE")])
    expect(merged.map((i) => [i.id, i.status])).toEqual([
      ["i1", "OPENED"],
      ["i2", "REVOKED"],
      ["i3", "ACTIVE"],
    ])
  })
})

describe("invitesSentTitle", () => {
  it("names one person, counts several", () => {
    expect(invitesSentTitle([{ ...invite("i1", "c1", "ACTIVE"), contactName: "Linh" }])).toBe("Invite sent to Linh")
    expect(invitesSentTitle([invite("i1", "c1", "ACTIVE"), invite("i2", "c2", "ACTIVE")])).toBe("Invites sent to 2 people")
  })
})

describe("taskClientScope", () => {
  const byId = new Map([
    [1, { id: 1, name: "Acme", parentId: null, raw: { brandKind: "CLIENT" } }],
    [2, { id: 2, name: "Spring launch", parentId: 1, raw: {} }],
    [3, { id: 3, name: "Studio", parentId: null, raw: { brandKind: "INTERNAL" } }],
    [4, { id: 4, name: "Reel", parentId: 3, raw: {} }],
  ])

  it("reads the brand and project of a task's client", () => {
    expect(taskClientScope(1, byId)).toEqual({ brandId: 1, brandName: "Acme", projectId: null, internal: false })
    expect(taskClientScope(2, byId)).toEqual({ brandId: 1, brandName: "Acme", projectId: 2, internal: false })
  })

  it("follows an internal brand down to its projects", () => {
    expect(taskClientScope(4, byId)?.internal).toBe(true)
  })

  it("knows nothing about a task without a client or an unknown one", () => {
    expect(taskClientScope(null, byId)).toBeNull()
    expect(taskClientScope(99, byId)).toBeNull()
  })
})
