"use client"

import { useId, useState } from "react"
import { Send } from "lucide-react"

import { inviteToAgency, inviteToWorkspace } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import type { InvitationScope, WorkspaceRole } from "@/lib/api"
import { formatRole } from "@/lib/format-invitation"
import { Button } from "@/components/ui/button"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { toast } from "@/components/ui/toast"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const ROLES: WorkspaceRole[] = ["MEMBER", "ADMIN", "OWNER"]
// Handed to the Select so the closed trigger shows "Editor", not the raw "MEMBER" value.
const ROLE_ITEMS = ROLES.map((r) => ({ value: r, label: formatRole(r) }))
const SCOPE_OPTIONS: { value: InvitationScope; label: string }[] = [
  { value: "AGENCY", label: "Agency" },
  { value: "FOLDER", label: "This folder" },
]
const PENDING_INVITE_HINT = "They'll appear under Invitations until they accept."

/**
 * QA S6 (BUG-S6-003) — why an invite was refused, in the inviter's words.
 *
 * <p>The server already tells these apart: 1001 the account doesn't exist, 1110 they are in this folder already,
 * 1115 they are a client of this agency, 429 the invite rate limit. Every one of them reached the dialog as the same
 * sentence, so "gpt-qa-nobody" (no such account) and "testeditor" (already here) read identically and there was no way
 * to tell a typo from a duplicate. The identifier is normalised server-side (`trim().toLowerCase()` in
 * `WorkspaceInvitationServiceImpl`), so "TESTEDITOR2" and "  testeditor2  " resolve to the same person — what looked
 * like a case/whitespace bug was this one message. 1637 is the agency's "already here".
 */
export function inviteErrorMessage(err: unknown, who: string, scope: InvitationScope = "FOLDER"): string {
  switch (apiErrorCode(err)) {
    case 1001:
      return `No account matches “${who}”. Check the username or email and try again.`
    case 1110:
      return `${who} is already in this folder. You'll find them under Members.`
    case 1115:
      return scope === "AGENCY"
        ? `${who} is a client of this agency, so they can't join it as a team member.`
        : `${who} is a client of this agency, so they can't join a folder as a team member.`
    case 1637:
      return `${who} is already in this agency.`
    case 429:
      return "Too many invites in a short time. Wait a few minutes and try again."
    default:
      // English only: the server's own text is Vietnamese.
      return apiErrorMessage(err, "Couldn't send the invite. Please try again.")
  }
}

interface InviteDialogProps {
  /** The folder "This folder" invites to. Left out on the agency's own page: the dialog invites into the agency only. */
  workspaceId?: string | null
  /** The agency "Agency" invites to. Pass it only when the API says this viewer may (`canInviteToAgency`). */
  agency?: { id: string; name: string } | null
  onInvited?: () => void
}

/**
 * Invite someone, into the agency or into one folder. Into the agency is the default when the viewer may do it: the person
 * joins with no folder and sees only the tasks assigned to them, so there is no role to pick. With only one of the two
 * available the dialog simply is that one, with no choice shown.
 */
export default function InviteDialog({ workspaceId, agency, onInvited }: InviteDialogProps) {
  const [open, setOpen] = useState(false)
  const [usernameOrEmail, setUsernameOrEmail] = useState("")
  const [pickedScope, setPickedScope] = useState<InvitationScope>("AGENCY")
  const [role, setRole] = useState<WorkspaceRole>("MEMBER")
  const [message, setMessage] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scopeLabelId = useId()

  const canChoose = Boolean(agency && workspaceId)
  const agencyOnly = Boolean(agency) && !workspaceId
  const targetAgency = agency && (agencyOnly || pickedScope === "AGENCY") ? agency : null
  const scope: InvitationScope = targetAgency ? "AGENCY" : "FOLDER"

  function reset() {
    setUsernameOrEmail("")
    setPickedScope("AGENCY")
    setRole("MEMBER")
    setMessage("")
    setError(null)
  }

  /** Sends the invite; resolves to what the toast says happened, which depends on where it went. */
  async function sendInvite(who: string): Promise<{ title: string; description: string } | null> {
    const note = message.trim() || undefined
    if (targetAgency) {
      const { data } = await inviteToAgency(targetAgency.id, { usernameOrEmail: who, message: note })
      return { title: data.reinvite ? `Invite sent again to ${who}` : `Invite sent to ${who}`, description: PENDING_INVITE_HINT }
    }
    if (!workspaceId) return null
    const { data } = await inviteToWorkspace(workspaceId, { usernameOrEmail: who, role, message: note })
    // QA S5 (BUG-S5-002, SI-13): the dialog used to just close. Someone already in the agency is added on the spot
    // and someone else gets a pending invite — two quite different outcomes, and nothing on screen said which, so
    // the Invitations table looking empty afterwards read as a failure.
    return {
      title: data.directAdd ? `${who} was added to this folder` : data.reinvite ? `Invite sent again to ${who}` : `Invite sent to ${who}`,
      description: data.directAdd ? `Their role here is ${formatRole(role)} — no invite to accept.` : PENDING_INVITE_HINT,
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!usernameOrEmail.trim()) return

    const who = usernameOrEmail.trim()
    setSubmitting(true)
    setError(null)
    try {
      const sent = await sendInvite(who)
      if (!sent) return
      setOpen(false)
      reset()
      toast.add({ type: "success", ...sent })
      onInvited?.()
    } catch (err) {
      setError(inviteErrorMessage(err, who, scope))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger
        render={agencyOnly ? <Button variant="outline" size="sm" className="gap-1.5" /> : <Button className="gap-1.5" />}
      >
        <Send className="size-4" />
        {agencyOnly ? "Invite to agency" : "Invite people"}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{canChoose ? "Invite people" : agencyOnly ? "Invite to agency" : "Invite to folder"}</DialogTitle>
          {targetAgency ? (
            <DialogDescription>
              They join {targetAgency.name} and see only the tasks assigned to them. A folder appears for them when you
              assign them a task there.
            </DialogDescription>
          ) : (
            <DialogDescription>
              Enter a username or email. If they&apos;re already part of your agency
              they&apos;re added immediately, otherwise they&apos;ll get a pending invite.
            </DialogDescription>
          )}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {canChoose && (
            <div className="flex flex-col items-start gap-1.5">
              <span id={scopeLabelId} className="text-sm font-medium text-foreground">
                Invite to
              </span>
              <SegmentedToggle
                aria-labelledby={scopeLabelId}
                value={pickedScope}
                onChange={setPickedScope}
                options={SCOPE_OPTIONS}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="invite-target" className="text-sm font-medium text-foreground">
              Username or email
            </label>
            <input
              id="invite-target"
              value={usernameOrEmail}
              onChange={(e) => setUsernameOrEmail(e.target.value)}
              placeholder="jane.doe or jane@acme.com"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
            />
          </div>

          {scope === "FOLDER" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">Role</span>
              <Select items={ROLE_ITEMS} value={role} onValueChange={(v) => setRole(v as WorkspaceRole)}>
                <SelectTrigger className="h-9 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {formatRole(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="invite-message" className="text-sm font-medium text-foreground">
              Message <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <textarea
              id="invite-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add a short note..."
              maxLength={500}
              rows={3}
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={submitting}>
              <Send className="size-3.5" />
              {submitting ? "Sending..." : "Send invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
