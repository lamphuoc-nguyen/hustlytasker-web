"use client"

/** The guest review page's dialogs and the email-updates strip — the parts that ask the
 *  guest for something (their name, a decision, an email code) rather than show the video. */
import { useEffect, useRef, useState } from "react"
import { Check, Mail, Send } from "lucide-react"

import { cn } from "@/lib/utils"
import {
  ApiError,
  GUEST_IDENTITY_REQUIRED,
  createGuestIdentity,
  getGuestNotificationStatus,
  requestGuestPin,
  submitGuestDecision,
  verifyGuestPin,
} from "@/lib/api"
import type { GuestDecision, ShareContentVersion } from "@/lib/api"
import type { StoredGuestIdentity } from "@/lib/api/guest-review"
import { describeGuestError } from "@/components/review-share/guest-review-shared"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/**
 * Email updates about this video. Approving or requesting changes emails the guest a code; entering it turns updates on.
 */
export function EmailUpdatesStrip({
  slug,
  assetId,
  identity,
  onLinkLost,
}: {
  slug: string
  assetId: string
  identity: StoredGuestIdentity
  onLinkLost: (err: unknown) => boolean
}) {
  const [subscribed, setSubscribed] = useState<boolean | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState<"send" | "verify" | null>(null)
  const [note, setNote] = useState<{ error: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    getGuestNotificationStatus(slug, assetId)
      .then(({ data }) => {
        if (!cancelled) setSubscribed(data.subscribed)
      })
      .catch((err) => {
        // A stale guest session, or anything else: this strip is optional, so just leave it out.
        if (!cancelled && !onLinkLost(err)) setUnavailable(true)
      })
    return () => {
      cancelled = true
    }
  }, [slug, assetId, onLinkLost])

  async function sendCode() {
    setBusy("send")
    setNote(null)
    try {
      await requestGuestPin(slug, identity.email)
      setNote({
        error: false,
        text: `If there's an email update waiting to be confirmed, a new code is on its way to ${identity.email}.`,
      })
    } catch (err) {
      if (!onLinkLost(err)) setNote({ error: true, text: describeGuestError(err, "Couldn't send a code. Try again.") })
    } finally {
      setBusy(null)
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = code.trim()
    if (!trimmed || busy) return
    setBusy("verify")
    setNote(null)
    try {
      const { data } = await verifyGuestPin(slug, identity.email, trimmed)
      if (data.status === "VERIFIED") {
        setSubscribed(true)
      } else {
        setNote({
          error: false,
          text: "There's nothing waiting to be confirmed yet. You'll get a code by email after you approve or request changes.",
        })
      }
      setCode("")
    } catch (err) {
      if (!onLinkLost(err)) setNote({ error: true, text: describeGuestError(err, "Couldn't check that code. Try again.") })
    } finally {
      setBusy(null)
    }
  }

  if (unavailable || subscribed === null) return null

  if (subscribed) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Mail className="size-3.5 shrink-0" />
        <p>
          Email updates are on for <span className="font-medium text-foreground">{identity.email}</span>.
        </p>
        <HelpTip
          label="About email updates"
          content={`You'll get an email at ${identity.email} when there's news about this video.`}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
      <Mail className="size-3.5 shrink-0 text-muted-foreground" />
      {/* What to do stays printed; when the code arrives is behind the (?). */}
      <span className="text-muted-foreground">
        Want emails about new versions? Enter the code we send to{" "}
        <span className="font-medium text-foreground">{identity.email}</span>.
      </span>
      <HelpTip
        label="About email updates"
        content={`After you approve or request changes we email a code to ${identity.email}. Enter it here.`}
      />
      <form onSubmit={verify} className="flex items-center gap-1.5">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={12}
          placeholder="Code"
          aria-label="Code from the email"
          autoComplete="one-time-code"
          className="h-7 w-24 text-xs"
        />
        <Button type="submit" size="xs" disabled={!code.trim() || busy !== null}>
          {busy === "verify" && <Spinner className="size-3" />}
          Confirm
        </Button>
      </form>
      <Button type="button" size="xs" variant="ghost" disabled={busy !== null} onClick={() => void sendCode()}>
        {busy === "send" && <Spinner className="size-3" />}
        Send a new code
      </Button>
      {note && (
        <p className={cn("basis-full", note.error ? "text-destructive" : "text-muted-foreground")}>{note.text}</p>
      )}
    </div>
  )
}

// ─── Dialogs ───

export function IdentityDialog({
  slug,
  reason,
  onClose,
  onIdentified,
  onLinkLost,
}: {
  slug: string
  reason: string
  onClose: () => void
  onIdentified: (identity: StoredGuestIdentity) => void
  onLinkLost: (err: unknown) => boolean
}) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!name.trim() || !email.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      onIdentified(await createGuestIdentity(slug, { name: name.trim(), email: email.trim() }))
    } catch (err) {
      if (onLinkLost(err)) return
      setError(
        err instanceof ApiError && err.status === 400
          ? "Check that the email address is valid."
          : describeGuestError(err, "Couldn't save your details. Try again.")
      )
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Who&apos;s reviewing?</DialogTitle>
          <DialogDescription>{reason}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
          className="flex flex-col gap-2"
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={100} />
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            maxLength={254}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !email.trim() || submitting} className="gap-1.5">
              {submitting && <Spinner className="size-3.5" />}
              Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DecisionDialog({
  slug,
  version,
  decision,
  notesPending = false,
  withIdentity,
  reidentify,
  onClose,
  onDone,
  onLinkLost,
}: {
  slug: string
  version: ShareContentVersion
  decision: GuestDecision
  /** T2: the client's comments on this cut are waiting to go to the team — Request changes sends them, note or not. */
  notesPending?: boolean
  withIdentity: (reason: string, action: () => Promise<void>) => void
  reidentify: (reason: string, action: () => Promise<void>) => void
  onClose: () => void
  onDone: () => void
  onLinkLost: (err: unknown) => boolean
}) {
  const [note, setNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // With a (?) in the header, a dialog would focus it first; the note is where the client starts typing.
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const approving = decision === "APPROVE"
  // Without comments waiting, the note is the only place the team learns what to change, so it's required there.
  const canSubmit = approving || notesPending || note.trim().length > 0
  // What the client must know before sending stays printed; the rest waits behind the (?) after the title.
  // Approving: the title asks it and the field says "Optional note…", so the whole description goes in the tip.
  const description = approving
    ? "Let the team know this version is good to go. You can add an optional note."
    : notesPending
      ? "Your comments on the video go to the team now. Add anything else below."
      : "Describe the changes you need."
  const tip = approving
    ? description
    : notesPending
      ? null
      : "Timecoded comments on the video help too."

  function submit() {
    if (!canSubmit || submitting) return
    const payload = { versionId: version.id, decision, note: note.trim() || undefined }
    const reason = approving
      ? "Add your name so the team knows who approved this."
      : "Add your name so the team knows who asked for changes."
    const send = async () => {
      setSubmitting(true)
      setError(null)
      try {
        const { data } = await submitGuestDecision(slug, payload)
        toast.add({
          type: "success",
          title: approving ? "Approved — thanks!" : "Change request sent",
          // Approving doesn't close the work: the team confirms it on their side (spec v2 §9.5).
          description: !data.head
            ? "This is an older version. The team works from the newest one."
            : approving
              ? "Thanks — the team will finalise it."
              : "The team will get back to you with a new version.",
        })
        onDone()
      } catch (err) {
        setSubmitting(false)
        if (err instanceof ApiError && err.code === GUEST_IDENTITY_REQUIRED) {
          reidentify(reason, send)
        } else if (!onLinkLost(err)) {
          setError(describeGuestError(err, "Couldn't send your decision. Try again."))
        }
      }
    }
    withIdentity(reason, send)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="sm:max-w-md" initialFocus={noteRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>
              {approving ? `Approve version ${version.versionNumber ?? ""}?` : "What should change?"}
            </DialogTitle>
            {tip && <HelpTip label={approving ? "About approving" : "About requesting changes"} content={tip} />}
          </div>
          {/* Approving keeps it for aria-describedby only: the dialog is still announced with it. */}
          <DialogDescription className={approving ? "sr-only" : undefined}>{description}</DialogDescription>
        </DialogHeader>
        <textarea
          ref={noteRef}
          autoFocus
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          maxLength={5000}
          placeholder={approving ? "Optional note…" : "e.g. Swap the music in the intro, trim the last shot…"}
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!canSubmit || submitting} className="gap-1.5">
            {submitting ? <Spinner className="size-3.5" /> : approving ? <Check className="size-3.5" /> : <Send className="size-3.5" />}
            {approving ? "Approve" : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
