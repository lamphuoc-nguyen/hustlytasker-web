"use client"

import { useState } from "react"
import { Send } from "lucide-react"

import { inviteToWorkspace } from "@/lib/api"
import type { WorkspaceRole } from "@/lib/api"
import { formatRole, INVALID_EMAIL_MESSAGE, inviteErrorMessage, isEmailAddress } from "@/lib/format-invitation"
import { Button } from "@/components/ui/button"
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
// Handed to the Select so the closed trigger shows "Member", not the raw "MEMBER" value.
const ROLE_ITEMS = ROLES.map((r) => ({ value: r, label: formatRole(r) }))

interface InviteDialogProps {
  workspaceId: string
  onInvited?: () => void
}

export default function InviteDialog({ workspaceId, onInvited }: InviteDialogProps) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<WorkspaceRole>("MEMBER")
  const [message, setMessage] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function reset() {
    setEmail("")
    setRole("MEMBER")
    setMessage("")
    setError(null)
  }

  // U15: email → its format → whether an account uses it (the server's answer). Nobody's account is made for them.
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!isEmailAddress(email)) {
      setError(INVALID_EMAIL_MESSAGE)
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await inviteToWorkspace(workspaceId, {
        usernameOrEmail: email.trim(),
        role,
        message: message.trim() || undefined,
      })
      setOpen(false)
      reset()
      onInvited?.()
    } catch (err) {
      setError(inviteErrorMessage(err))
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
          <DialogTitle>Invite to workspace</DialogTitle>
          <DialogDescription>
            Enter the email of their account. Someone already in your agency is added right away; anyone else gets
            an invite to accept. People without an account need to sign up first.
          </DialogDescription>
        </DialogHeader>

        {/* noValidate: the browser's own email bubble would say it differently from the error line below. */}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="invite-target" className="text-sm font-medium text-foreground">
              Email
            </label>
            <input
              id="invite-target"
              type="email"
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) setError(null)
              }}
              placeholder="jane@acme.com"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "invite-error" : undefined}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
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

          {error && (
            <p id="invite-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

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
