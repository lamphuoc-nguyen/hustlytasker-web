import { ApiError } from "@/lib/api"
import type { InvitationStatus, WorkspaceRole } from "@/lib/api"

export type ExpiryUrgency = "normal" | "soon" | "today" | "expired" | "resolved"

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
}

const STATUS_LABELS: Record<InvitationStatus, string> = {
  PENDING: "Pending",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  EXPIRED: "Expired",
  REVOKED: "Revoked",
}

export function formatRole(role: WorkspaceRole): string {
  return ROLE_LABELS[role]
}

export function formatInvitationStatus(status: InvitationStatus): string {
  return STATUS_LABELS[status]
}

/**
 * U15 — a team invite is by email: something@domain.tld with no spaces. Only the shape is checked here; whether an
 * account uses it is the server's answer (see inviteErrorMessage).
 */
export function isEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

export const INVALID_EMAIL_MESSAGE = "Enter a valid email address, like jane@acme.com."

/**
 * U15 — what a failed invite tells the person sending it, in plain words rather than the server's own (Vietnamese)
 * message. The server never creates an account for an unknown email: it answers 1001 and nothing is sent.
 */
const INVITE_ERRORS: Record<number, string> = {
  1001: "User does not exist — no account uses this email. They need to sign up first.",
  1110: "They're already a member of this workspace.",
  1115: "This person is one of your agency's clients, so they can't join the team.",
  429: "Too many invites in a short time. Try again later.",
}

export function inviteErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return "Couldn't send the invite. Please try again."
  return (err.code !== undefined && INVITE_ERRORS[err.code]) || err.message
}

export function formatDateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function formatExpiry(
  status: InvitationStatus,
  expiresAt: string,
  respondedAt: string | null
): { label: string; urgency: ExpiryUrgency } {
  if (status === "ACCEPTED") {
    return {
      label: respondedAt ? `Accepted ${formatDateLabel(respondedAt)}` : "Accepted",
      urgency: "resolved",
    }
  }
  if (status === "DECLINED") {
    return {
      label: respondedAt ? `Declined ${formatDateLabel(respondedAt)}` : "Declined",
      urgency: "resolved",
    }
  }
  if (status === "REVOKED") {
    return { label: "Revoked", urgency: "resolved" }
  }
  if (status === "EXPIRED") {
    return { label: "Expired", urgency: "expired" }
  }

  // PENDING
  const diffMs = new Date(expiresAt).getTime() - Date.now()
  if (diffMs <= 0) return { label: "Expired", urgency: "expired" }

  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))
  if (diffDays <= 0) return { label: "Expires today", urgency: "today" }
  if (diffDays === 1) return { label: "In 1 day", urgency: "soon" }
  if (diffDays <= 2) return { label: `In ${diffDays} days`, urgency: "soon" }
  return { label: `In ${diffDays} days`, urgency: "normal" }
}
