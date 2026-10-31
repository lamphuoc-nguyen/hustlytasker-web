"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Ban, Check, Copy, Inbox, KeyRound, UserMinus, UserPlus } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { formatDateLabel, formatExpiry } from "@/lib/format-invitation"
import {
  ApiError,
  approveCrossTeamRequest,
  getAgencyInvitations,
  getPendingCrossTeamRequests,
  getProfileMembers,
  getProfileWorkspaces,
  rejectCrossTeamRequest,
  removeCrossTeamAccess,
  requestCrossTeamAccess,
  revokeAgencyInvitation,
} from "@/lib/api"
import type {
  ProfileAccessRequestResponse,
  ProfileMemberResponse,
  ProfileResponse,
  ProfileRole,
  WorkspaceInvitationResponse,
} from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import InviteDialog from "@/components/dashboard/invite-dialog"
import { toast } from "@/components/ui/toast"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  UnpaidPayWarning,
  checkMemberUnpaidPay,
  type UnpaidPayCheck,
} from "@/components/dashboard/payroll/unpaid-pay-warning"

/** Cross-team error codes (ErrorCode 1116–1124) plus the seat cap an approval can hit. */
const ACCESS_ERROR_MESSAGES: Record<number, string> = {
  1116: "They're the only Owner of a folder in this agency. Make someone else Owner there first.",
  1118: "You already have a pending request for that agency.",
  1119: "You already have 5 pending requests. Wait for one to be answered first.",
  1120: "That request no longer exists.",
  1121: "That request was already answered.",
  1122: "They no longer have access to this agency.",
  1123: "They're this agency's last Owner, so they can't be removed.",
  1124: "You can't remove someone whose role is above yours.",
  1273: "Your plan has no seats left. Add seats in Plans & Billing, then approve again.",
}

function accessErrorMessage(err: unknown, fallback: string, overrides: Record<number, string> = {}): string {
  if (!(err instanceof ApiError)) return fallback
  return (err.code !== undefined && (overrides[err.code] ?? ACCESS_ERROR_MESSAGES[err.code])) || err.message
}

const ROLE_RANK: Record<ProfileRole, number> = { OWNER: 0, ADMIN: 1, USER: 2, CLIENT: 3 }
const ROLE_LABELS: Record<ProfileRole, string> = { OWNER: "Owner", ADMIN: "Admin", USER: "User", CLIENT: "Client" }

function personName(person: { displayName: string | null; username: string | null }): string {
  return person.displayName || person.username || "Unknown user"
}

function inviteeName(invitation: WorkspaceInvitationResponse): string {
  return invitation.invitedUserDisplayName || invitation.invitedUsername || invitation.invitedUserEmail || "Unknown user"
}

/** "Expires in 3 days", or "Expired" for a pending invitation nobody has marked yet. */
function inviteExpiry(invitation: WorkspaceInvitationResponse): string {
  const { label, urgency } = formatExpiry("PENDING", invitation.expiresAt, null)
  return urgency === "expired" || urgency === "today" ? label : `Expires ${label.toLowerCase()}`
}

interface TeamAccessPanelProps {
  profile: ProfileResponse
  /** OWNER/ADMIN of this team — sees its ID, pending requests and who has access. */
  canManage: boolean
  /** OWNER/ADMIN of any team — the backend only lets them request access to another one. */
  canRequest: boolean
  currentUserId: string | null
}

/** Render with `key={profile.id}` so switching teams starts from a fresh load. */
export default function TeamAccessPanel({ profile, canManage, canRequest, currentUserId }: TeamAccessPanelProps) {
  const [requests, setRequests] = useState<ProfileAccessRequestResponse[]>([])
  const [members, setMembers] = useState<ProfileMemberResponse[]>([])
  const [invitations, setInvitations] = useState<WorkspaceInvitationResponse[]>([])
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(canManage)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  // Round C: removing someone from the team removes every workspace membership too (no warning server-side), so their
  // unpaid pay is checked in each of the team's workspaces before the confirm.
  const [removalCheck, setRemovalCheck] = useState<{ userId: string; result: UnpaidPayCheck } | null>(null)
  /** The latest unpaid-pay check asked for — an earlier one that answers later is dropped. */
  const removalCheckSeq = useRef(0)
  const [copied, setCopied] = useState(false)
  const canInvite = profile.canInviteToAgency === true

  useEffect(() => {
    if (!canManage) return
    let cancelled = false
    Promise.all([
      getPendingCrossTeamRequests(profile.id),
      getProfileMembers(profile.id),
      // The list below the roster: when it can't be read, everything else here still works.
      canInvite ? getAgencyInvitations(profile.id, "PENDING").catch(() => null) : null,
    ])
      .then(([pending, roster, pendingInvitations]) => {
        if (cancelled) return
        setRequests(pending.data)
        setMembers(roster.data)
        setInvitations(pendingInvitations?.data ?? [])
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load agency access.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [canManage, canInvite, profile.id, reloadKey])

  const sortedMembers = useMemo(
    () =>
      [...members].sort(
        (a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role] || personName(a).localeCompare(personName(b))
      ),
    [members]
  )

  function retry() {
    setLoading(true)
    setReloadKey((k) => k + 1)
  }

  async function copyTeamId() {
    try {
      await navigator.clipboard.writeText(profile.id)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.add({ type: "error", title: "Couldn't copy", description: "Select the ID and copy it by hand." })
    }
  }

  async function handleDecision(request: ProfileAccessRequestResponse, approve: boolean) {
    setBusyRequestId(request.id)
    try {
      if (approve) await approveCrossTeamRequest(request.id)
      else await rejectCrossTeamRequest(request.id)
      setRequests((prev) => prev.filter((r) => r.id !== request.id))
      toast.add({
        type: "success",
        title: approve ? `${personName(request)} now has access` : "Request declined",
      })
      // Refresh the roster so the new person shows up below.
      if (approve) setReloadKey((k) => k + 1)
    } catch (err) {
      toast.add({
        type: "error",
        title: approve ? "Couldn't approve request" : "Couldn't decline request",
        description: accessErrorMessage(err, "Please try again."),
      })
      // Already answered elsewhere, or gone — drop it from the list.
      if (err instanceof ApiError && (err.code === 1120 || err.code === 1121)) {
        setRequests((prev) => prev.filter((r) => r.id !== request.id))
      }
    } finally {
      setBusyRequestId(null)
    }
  }

  async function askRemove(member: ProfileMemberResponse) {
    const seq = ++removalCheckSeq.current
    setConfirmRemoveId(member.userId)
    setRemovalCheck(null)
    let result: UnpaidPayCheck
    try {
      const { data: workspaces } = await getProfileWorkspaces(profile.id)
      result = await checkMemberUnpaidPay(
        workspaces.map((ws) => ({ id: ws.id, name: ws.name })),
        member.userId
      )
    } catch {
      result = { owed: [], unchecked: [`${profile.name}'s folders`] }
    }
    // Remove was pressed on someone else meanwhile: their check is the one on screen.
    if (seq !== removalCheckSeq.current) return
    setRemovalCheck({ userId: member.userId, result })
  }

  async function handleRemove(member: ProfileMemberResponse) {
    setRemovingId(member.userId)
    try {
      await removeCrossTeamAccess(profile.id, member.userId)
      setMembers((prev) => prev.filter((m) => m.userId !== member.userId))
      setConfirmRemoveId(null)
      toast.add({ type: "success", title: `${personName(member)} removed from ${profile.name}` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't remove access",
        description: accessErrorMessage(err, "Please try again."),
      })
    } finally {
      setRemovingId(null)
    }
  }

  async function handleRevoke(invitation: WorkspaceInvitationResponse) {
    setRevokingId(invitation.id)
    try {
      await revokeAgencyInvitation(profile.id, invitation.id)
      setInvitations((prev) => prev.filter((i) => i.id !== invitation.id))
      toast.add({ type: "success", title: `Invitation to ${inviteeName(invitation)} revoked` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't revoke the invitation",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setRevokingId(null)
    }
  }

  // Mirrors the backend: nobody removes someone ranked above them. Removing yourself is left out on purpose.
  function canRemove(member: ProfileMemberResponse): boolean {
    if (member.userId === currentUserId) return false
    return profile.role === "OWNER" || member.role !== "OWNER"
  }

  return (
    <div className="flex flex-col gap-5">
      {canManage && (
        <>
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-1.5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <KeyRound className="size-4" />
                Agency ID
              </h2>
              <HelpTip
                topic="Agency ID"
                content={`Someone who runs another agency can use this ID to request access to ${profile.name}. Approved people join as users. They see a folder once a task in it is assigned to them, or once they're invited to it.`}
              />
            </div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-muted/50 px-3 py-2 font-mono text-xs text-foreground">
                {profile.id}
              </code>
              <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={copyTeamId}>
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </Card>

          {loadError ? (
            <FormAlert variant="error">
              {loadError}{" "}
              <button type="button" onClick={retry} className="font-medium underline underline-offset-2">
                Try again
              </button>
            </FormAlert>
          ) : (
            <>
              <Card className="overflow-hidden p-0">
                <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    Access requests
                    {requests.length > 0 && <Badge variant="secondary">{requests.length}</Badge>}
                  </h2>
                  <HelpTip
                    topic="Access requests"
                    content="Nobody is notified when a request arrives, so check back here. Approving uses a seat on your plan."
                  />
                </div>
                {loading ? (
                  <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading…</p>
                ) : requests.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
                    <Inbox className="size-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">No pending requests.</p>
                  </div>
                ) : (
                  <div className="flex flex-col divide-y divide-border">
                    {requests.map((request) => {
                      const busy = busyRequestId === request.id
                      return (
                        <div key={request.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                          <Avatar className="size-9">
                            <AvatarImage src={request.avatarUrl ?? undefined} alt={personName(request)} />
                            <AvatarFallback>{getInitials(personName(request))}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">{personName(request)}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {request.username ? `@${request.username} · ` : ""}Asked {formatDateLabel(request.createdAt)}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => handleDecision(request, false)}
                            >
                              Decline
                            </Button>
                            <Button size="sm" disabled={busy} onClick={() => handleDecision(request, true)}>
                              {busy && <Spinner className="size-3.5" />}
                              Approve
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </Card>

              <Card className="overflow-hidden p-0">
                <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
                  <h2 className="text-sm font-semibold text-foreground">People with access</h2>
                  <HelpTip
                    topic="People with access"
                    content={`Everyone in ${profile.name}. Removing someone also removes them from every folder in it.`}
                  />
                  {canInvite && (
                    <div className="ml-auto">
                      <InviteDialog agency={profile} onInvited={() => setReloadKey((k) => k + 1)} />
                    </div>
                  )}
                </div>
                {loading ? (
                  <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading…</p>
                ) : (
                  <div className="flex flex-col divide-y divide-border">
                    {sortedMembers.map((member) => {
                      const confirming = confirmRemoveId === member.userId
                      const removing = removingId === member.userId
                      const check = removalCheck?.userId === member.userId ? removalCheck.result : null
                      const checking = confirming && check === null
                      return (
                        <div key={member.userId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                          <Avatar className="size-9">
                            <AvatarImage src={member.avatarUrl ?? undefined} alt={personName(member)} />
                            <AvatarFallback>{getInitials(personName(member))}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {personName(member)}
                              {member.userId === currentUserId && (
                                <span className="font-normal text-muted-foreground"> (you)</span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              @{member.username} · Since {formatDateLabel(member.grantedAt)}
                            </p>
                          </div>
                          <Badge variant="outline" className="shrink-0">
                            {ROLE_LABELS[member.role]}
                          </Badge>
                          {canRemove(member) &&
                            (confirming ? (
                              <div className="flex shrink-0 gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={removing}
                                  onClick={() => setConfirmRemoveId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  disabled={removing || checking}
                                  onClick={() => handleRemove(member)}
                                >
                                  {(removing || checking) && <Spinner className="size-3.5" />}
                                  {check && check.owed.length > 0 ? "Remove anyway" : "Remove"}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="shrink-0 gap-1.5 text-muted-foreground"
                                onClick={() => void askRemove(member)}
                              >
                                <UserMinus className="size-3.5" />
                                Remove
                              </Button>
                            ))}
                          {confirming && (
                            <div className="basis-full" aria-live="polite">
                              {checking ? (
                                <p className="text-xs text-muted-foreground">Checking unpaid pay...</p>
                              ) : (
                                check && <UnpaidPayWarning name={personName(member)} check={check} showWorkspaces />
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </Card>

              {invitations.length > 0 && (
                <Card className="overflow-hidden p-0">
                  <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      Pending invitations
                      <Badge variant="secondary">{invitations.length}</Badge>
                    </h2>
                    <HelpTip
                      topic="Pending invitations"
                      content={`People invited into ${profile.name} who haven't answered yet. Accepting uses a seat on your plan.`}
                    />
                  </div>
                  <div className="flex flex-col divide-y divide-border">
                    {invitations.map((invitation) => (
                      <div key={invitation.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                        <Avatar className="size-9">
                          <AvatarFallback>{getInitials(inviteeName(invitation))}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">{inviteeName(invitation)}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {invitation.invitedUsername ? `@${invitation.invitedUsername} · ` : ""}
                            {inviteExpiry(invitation)}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="shrink-0 gap-1.5 text-muted-foreground"
                          disabled={revokingId === invitation.id}
                          aria-label={`Revoke the invitation to ${inviteeName(invitation)}`}
                          onClick={() => handleRevoke(invitation)}
                        >
                          {revokingId === invitation.id ? <Spinner className="size-3.5" /> : <Ban className="size-3.5" />}
                          Revoke
                        </Button>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}
        </>
      )}

      {canRequest && (
        <Card className="flex items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Join another agency</h2>
            <HelpTip
              topic="Join another agency"
              content="Ask for access with that agency's ID. One of its Owners or Admins has to approve it."
            />
          </div>
          <RequestAccessDialog />
        </Card>
      )}
    </div>
  )
}

function RequestAccessDialog() {
  const [open, setOpen] = useState(false)
  const [teamId, setTeamId] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const id = teamId.trim()
    if (!id) return
    setSubmitting(true)
    setError(null)
    try {
      await requestCrossTeamAccess(id)
      setOpen(false)
      setTeamId("")
      toast.add({
        type: "success",
        title: "Request sent",
        description: "Their Owners and Admins aren't notified automatically, so let them know it's waiting.",
      })
    } catch (err) {
      // 1120 here also covers "not an owner or admin anywhere", but this dialog is only shown to those who are.
      setError(accessErrorMessage(err, "Couldn't send the request.", { 1120: "No agency found with that ID." }))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) {
          setTeamId("")
          setError(null)
        }
      }}
    >
      <DialogTrigger render={<Button variant="outline" className="shrink-0 gap-1.5" />}>
        <UserPlus className="size-4" />
        Request access
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request access to an agency</DialogTitle>
          <DialogDescription>
            Paste the agency ID an Owner or Admin of that agency shared with you. You&apos;ll join as a user once they approve.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="team-access-id" className="text-sm font-medium text-foreground">
              Agency ID
            </label>
            <input
              id="team-access-id"
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              placeholder="e.g. 3f2b6c1e-8a4d-4f0e-9b7a-1c2d3e4f5a6b"
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground outline-none placeholder:font-sans placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !teamId.trim()}>
              {submitting && <Spinner className="size-3.5" />}
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
