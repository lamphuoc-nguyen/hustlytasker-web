import type { InvitationStatus, WorkspaceRole } from "@/lib/api"

export type ExpiryUrgency = "normal" | "soon" | "today" | "expired" | "resolved"

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  OWNER: "Owner",
  ADMIN: "Supervisor",
  MEMBER: "Editor",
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
