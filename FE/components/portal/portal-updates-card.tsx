"use client"

import { useState } from "react"
import { CheckCircle2 } from "lucide-react"

import { requestNotifyPin, verifyNotifyPin } from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import { usePortal } from "@/lib/hooks/use-portal"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"

const inputClassName =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

/**
 * Email notifications, behind an emailed code.
 *
 * The code step isn't ceremony: this form is on a public page, so without it
 * anyone holding the link could sign up an address that isn't theirs. The
 * backend rate limits the request on two windows at once (per email and per
 * IP), which is why a 429 here is reported as-is rather than retried.
 */
export default function PortalUpdatesCard() {
  const { token } = usePortal()
  const [step, setStep] = useState<"email" | "code" | "done">("email")
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)

  async function sendCode() {
    setBusy(true)
    setError(null)
    try {
      await requestNotifyPin(token, email.trim())
      setStep("code")
    } catch (err) {
      setError(portalErrorMessage(err, "Couldn't send the code. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  async function confirmCode() {
    setBusy(true)
    setError(null)
    try {
      const { data } = await verifyNotifyPin(token, code.trim())
      setConfirmation(data.message)
      setStep("done")
    } catch (err) {
      setError(portalErrorMessage(err, "That code didn't work. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-border p-4">
      <h2 className="text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
        Get updates
      </h2>

      {step === "done" ? (
        <p className="flex items-start gap-2 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          {confirmation || "You're subscribed. We'll email you when something needs you."}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            One email when something needs you — nothing else.
          </p>

          {step === "email" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (email.trim()) sendCode()
              }}
              className="flex flex-col gap-2"
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                aria-label="Email address"
                className={inputClassName}
              />
              <Button type="submit" size="sm" disabled={busy || !email.trim()} className="gap-2">
                {busy && <Spinner className="size-4" />}
                Get updates
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (code.trim()) confirmCode()
              }}
              className="flex flex-col gap-2"
            >
              <p className="text-sm text-muted-foreground">
                We sent a code to <span className="font-medium text-foreground">{email}</span>.
              </p>
              <input
                autoFocus
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Verification code"
                aria-label="Verification code"
                className={inputClassName}
              />
              <Button type="submit" size="sm" disabled={busy || !code.trim()} className="gap-2">
                {busy && <Spinner className="size-4" />}
                Confirm
              </Button>
              <button
                type="button"
                onClick={() => {
                  setStep("email")
                  setCode("")
                  setError(null)
                }}
                className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
              >
                Use a different email
              </button>
            </form>
          )}
        </>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </section>
  )
}
