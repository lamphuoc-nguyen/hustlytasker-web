"use client"

import { useState } from "react"
import { Send } from "lucide-react"

import { inviteToWorkspace } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import type { WorkspaceRole } from "@/lib/api"
import { formatRole } from "@/lib/format-invitation"
import { Button } from "@/components/ui/button"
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

/**
 * QA S6 (BUG-S6-003) — why an invite was refused, in the inviter's words.
 *
 * <p>The server already tells these apart: 1001 the account doesn't exist, 1110 they are in this folder already,
 * 1115 they are a client of this agency, 429 the invite rate limit. Every one of them reached the dialog as the same
 * sentence, so "gpt-qa-nobody" (no such account) and "testeditor" (already here) read identically and there was no way
 * to tell a typo from a duplicate. The identifier is normalised server-side (`trim().toLowerCase()` in
 * `WorkspaceInvitationServiceImpl`), so "TESTEDITOR2" and "  testeditor2  " resolve to the same person — what looked
 * like a case/whitespace bug was this one message.
 */
export function inviteErrorMessage(err: unknown, who: string): string {
  switch (apiErrorCode(err)) {
    case 1001:
      return `No account matches “${who}”. Check the username or email and try again.`
    case 1110:
      return `${who} is already in this folder. You'll find them under Members.`
    case 1115:
      return `${who} is a client of this agency, so they can't join a folder as a team member.`
    case 429:
      return "Too many invites in a short time. Wait a few minutes and try again."
    default:
      // English only: the server's own text is Vietnamese.
      return apiErrorMessage(err, "Couldn't send the invite. Please try again.")
  }
}

interface InviteDialogProps {
  workspaceId: string
  onInvited?: () => void
}

export default function InviteDialog({ workspaceId, onInvited }: InviteDialogProps) {
  const [open, setOpen] = useState(false)
  const [usernameOrEmail, setUsernameOrEmail] = useState("")
  const [role, setRole] = useState<WorkspaceRole>("MEMBER")
  const [message, setMessage] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function reset() {
    setUsernameOrEmail("")
    setRole("MEMBER")
    setMessage("")
    setError(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!usernameOrEmail.trim()) return

    const who = usernameOrEmail.trim()
    setSubmitting(true)
    setError(null)
    try {
      const { data } = await inviteToWorkspace(workspaceId, {
        usernameOrEmail: who,
        role,
        message: message.trim() || undefined,
      })
      setOpen(false)
      reset()
      // QA S5 (BUG-S5-002, SI-13): the dialog used to just close. Someone already in the agency is added on the spot
      // and someone else gets a pending invite — two quite different outcomes, and nothing on screen said which, so
      // the Invitations table looking empty afterwards read as a failure.
      toast.add({
        type: "success",
        title: data.directAdd ? `${who} was added to this folder` : data.reinvite ? `Invite sent again to ${who}` : `Invite sent to ${who}`,
        description: data.directAdd
          ? `Their role here is ${formatRole(role)} — no invite to accept.`
          : "They'll appear under Invitations until they accept.",
      })
      onInvited?.()
    } catch (err) {
      setError(inviteErrorMessage(err, who))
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
      <DialogTrigger render={<Button className="gap-1.5" />}>
        <Send className="size-4" />
        Invite people
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite to folder</DialogTitle>
          <DialogDescription>
            Enter a username or email. If they&apos;re already part of your agency
            they&apos;re added immediately, otherwise they&apos;ll get a pending invite.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
