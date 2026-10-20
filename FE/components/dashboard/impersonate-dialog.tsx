"use client"

import { useRef, useState } from "react"
import { Eye, Search } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { notifyIdentityChanged } from "@/lib/identity-events"
import { ApiError, getUserProfile, impersonate } from "@/lib/api"
import type { UserPublicResponse } from "@/lib/api"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"

/** What viewing as someone means — the dialog's tip (and its screen-reader description). */
export const IMPERSONATE_NOTE =
  "You'll see and act as them until you return to your account. Everything you do is logged with your name attached, and password changes are blocked."

const IMPERSONATE_ERRORS: Record<number, string> = {
  1001: "No user with that username.",
  1250: "Only system admins can view as another user.",
  1251: "That account is locked, so you can't view as it.",
  1346: "You can't view as another system admin.",
}

function impersonateError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "Too many attempts. Try again later."
  if (err.code !== undefined && IMPERSONATE_ERRORS[err.code]) return IMPERSONATE_ERRORS[err.code]
  if (err.status === 404) return IMPERSONATE_ERRORS[1001]
  return err.message
}

/** System admins only: find someone by username and switch this browser to their session. */
export default function ImpersonateDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [username, setUsername] = useState("")
  const [target, setTarget] = useState<UserPublicResponse | null>(null)
  const [looking, setLooking] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const usernameRef = useRef<HTMLInputElement>(null)

  async function lookUp(e: React.FormEvent) {
    e.preventDefault()
    const name = username.trim().replace(/^@/, "")
    if (!name) return
    setLooking(true)
    setError(null)
    setTarget(null)
    try {
      const { data } = await getUserProfile(name)
      setTarget(data)
    } catch (err) {
      setError(impersonateError(err, "Couldn't look that user up."))
    } finally {
      setLooking(false)
    }
  }

  async function start() {
    if (!target) return
    setStarting(true)
    setError(null)
    try {
      await impersonate(target.id)
      notifyIdentityChanged()
      // A full load on purpose, not router.push: the current user, workspaces and socket all belong to the old identity.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/dashboard")
    } catch (err) {
      setError(impersonateError(err, "Couldn't start viewing as this user."))
      setStarting(false)
    }
  }

  const targetName = target ? target.displayName || target.username : ""

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (starting) return
        onOpenChange(next)
        if (!next) {
          setUsername("")
          setTarget(null)
          setError(null)
        }
      }}
    >
      {/* The username first, so typing can start at once (the (?) in the header would otherwise take focus). */}
      <DialogContent initialFocus={usernameRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>View as another user</DialogTitle>
            <HelpTip topic="viewing as another user" content={IMPERSONATE_NOTE} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{IMPERSONATE_NOTE}</DialogDescription>
        </DialogHeader>

        <form onSubmit={lookUp} className="flex gap-2">
          <input
            ref={usernameRef}
            aria-label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Their exact username"
            autoComplete="off"
            spellCheck={false}
            disabled={starting}
            className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" variant="outline" className="shrink-0 gap-1.5" disabled={looking || starting || !username.trim()}>
            {looking ? <Spinner className="size-3.5" /> : <Search className="size-3.5" />}
            Find
          </Button>
        </form>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {target && (
          <div className="flex items-center gap-3 rounded-lg border border-border p-3">
            <Avatar className="size-10">
              <AvatarImage src={target.avatarUrl ?? undefined} alt={targetName} />
              <AvatarFallback>{getInitials(targetName)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">{targetName}</p>
              <p className="truncate text-xs text-muted-foreground">@{target.username}</p>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" disabled={starting} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" className="gap-1.5" disabled={!target || starting} onClick={start}>
            {starting ? <Spinner className="size-3.5" /> : <Eye className="size-3.5" />}
            {target ? `View as ${targetName}` : "View as user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
