"use client"

import { useState } from "react"
import { LinkIcon, Lock } from "lucide-react"

import { usePortal } from "@/lib/hooks/use-portal"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

/**
 * What a client sees instead of the portal: either a password prompt, or the
 * single generic "this link doesn't work" state.
 *
 * That second message is intentionally vague and must stay that way. The
 * backend answers expired, revoked, mistyped and never-existed with one
 * identical 404 so that someone guessing at tokens learns nothing from the
 * response; spelling out which one happened here would hand back exactly the
 * distinction the API refuses to make.
 */
export default function PortalGate() {
  const { locked, unlock, unlocking, unlockError } = usePortal()
  const [passphrase, setPassphrase] = useState("")

  if (!locked) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-muted/30 p-6 dark:bg-background">
        <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-xl border border-border bg-card p-8 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <LinkIcon className="size-5" />
          </span>
          <h1 className="text-lg font-semibold text-foreground">This link isn&apos;t available</h1>
          <p className="text-sm text-muted-foreground">
            It may have expired or been turned off. Ask your contact to send you a new one.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/30 p-6 dark:bg-background">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (passphrase.trim()) unlock(passphrase)
        }}
        className="flex w-full max-w-md flex-col gap-4 rounded-xl border border-border bg-card p-8"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Lock className="size-5" />
          </span>
          <h1 className="text-lg font-semibold text-foreground">This link is password protected</h1>
          <p className="text-sm text-muted-foreground">
            Enter the password your contact gave you to open your portal.
          </p>
        </div>

        <input
          autoFocus
          type="password"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          placeholder="Password"
          aria-label="Portal password"
          className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />

        {unlockError && <p className="text-sm text-destructive">{unlockError}</p>}

        <Button type="submit" disabled={unlocking || !passphrase.trim()} className="gap-2">
          {unlocking && <Spinner className="size-4" />}
          Open portal
        </Button>
      </form>
    </main>
  )
}
