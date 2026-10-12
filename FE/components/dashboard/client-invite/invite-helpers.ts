import type { ClientContactChannel, ClientContactResponse, ClientInviteResponse, ClientInviteStatus } from "@/lib/api"
import { liveChannels } from "@/components/dashboard/client-contacts/contact-form"

/** Plain words for an invite's state on the Share dialog. */
export const INVITE_STATUS_LABELS: Record<ClientInviteStatus, string> = {
  ACTIVE: "Not opened",
  OPENED: "Opened",
  REVOKED: "Revoked",
  CONTACT_ARCHIVED: "Contact archived",
}

/** The personal link still works: it can be revoked, and the person is already invited. */
export function isLiveInvite(invite: ClientInviteResponse): boolean {
  return invite.status === "ACTIVE" || invite.status === "OPENED"
}

export interface InviteCandidate {
  contact: ClientContactResponse
  channels: ClientContactChannel[]
  /** False when no channel would reach them — an invite they never hear about is useless. */
  selectable: boolean
}

/**
 * The contacts the picker offers: not archived, not already holding a live invite on this task, A to Z. Someone with
 * no channel on is listed but can't be picked.
 */
export function inviteCandidates(
  contacts: ClientContactResponse[],
  invites: ClientInviteResponse[],
): InviteCandidate[] {
  const invited = new Set(invites.filter(isLiveInvite).map((i) => i.contactId))
  return contacts
    .filter((c) => c.archivedAt === null && !invited.has(c.id))
    .map((contact) => {
      const channels = liveChannels(contact)
      return { contact, channels, selectable: channels.length > 0 }
    })
    .sort((a, b) => a.contact.name.localeCompare(b.contact.name, undefined, { sensitivity: "base" }))
}

/** Merge the invites a POST returned into the list: same id replaced, new ones appended. */
export function mergeInvites(current: ClientInviteResponse[], added: ClientInviteResponse[]): ClientInviteResponse[] {
  const byId = new Map(added.map((i) => [i.id, i]))
  const kept = current.map((i) => byId.get(i.id) ?? i)
  const known = new Set(current.map((i) => i.id))
  return [...kept, ...added.filter((i) => !known.has(i.id))]
}

/** The toast after Send invites, e.g. "Invite sent to Linh" / "Invites sent to 3 people". */
export function invitesSentTitle(sent: ClientInviteResponse[]): string {
  if (sent.length === 1) return `Invite sent to ${sent[0].contactName}`
  return `Invites sent to ${sent.length} people`
}

/** A task's client, read from the client tree: its brand, the project (if any) and whether the brand is internal. */
export interface TaskClientScope {
  brandId: number
  brandName: string
  projectId: number | null
  internal: boolean
}

export function taskClientScope(
  clientId: number | null,
  byId: ReadonlyMap<number, { id: number; name: string; parentId: number | null; raw: { brandKind?: string } }>,
): TaskClientScope | null {
  if (clientId === null) return null
  const node = byId.get(clientId)
  if (!node) return null
  const brand = node.parentId !== null ? byId.get(node.parentId) : node
  if (!brand) return null
  return {
    brandId: brand.id,
    brandName: brand.name,
    projectId: node.parentId !== null ? node.id : null,
    internal: brand.raw.brandKind === "INTERNAL",
  }
}
