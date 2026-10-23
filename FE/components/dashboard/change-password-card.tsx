"use client"

import { useState } from "react"
import Link from "next/link"
import { Check, Circle } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, changePassword } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

// Mirrors AuthServiceImpl.validatePasswordPolicy so the button only enables for
// a password the server will accept. The server still has the final say — it
// also rejects a short blacklist of common passwords.
const PASSWORD_RULES: { label: string; test: (password: string) => boolean }[] = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "A lowercase letter", test: (p) => /[a-z]/.test(p) },
  { label: "An uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { label: "A number", test: (p) => /\d/.test(p) },
  { label: "One of @ $ ! % * ? &", test: (p) => /[@$!%*?&]/.test(p) },
]

/** BCrypt silently truncates past 72 bytes, so the server rejects anything longer. */
const MAX_PASSWORD_BYTES = 72

/** ErrorCode.PASSWORD_NOT_SET_GOOGLE_ACCOUNT — Google sign-in accounts set a first password via "Forgot password". */
const GOOGLE_ACCOUNT_WITHOUT_PASSWORD = 1232

const inputClass =
  "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function PasswordField({
  label,
  id,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <input id={id} className={inputClass} {...props} />
    </div>
  )
}

export default function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [visible, setVisible] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<{ message: string; code?: number } | null>(null)

  const rulesMet = PASSWORD_RULES.map((rule) => rule.test(newPassword))
  const tooLong = new TextEncoder().encode(newPassword).length > MAX_PASSWORD_BYTES
  const sameAsCurrent = newPassword.length > 0 && newPassword === currentPassword
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword
  const canSubmit =
    currentPassword.length > 0 &&
    rulesMet.every(Boolean) &&
    !tooLong &&
    !sameAsCurrent &&
    confirmPassword === newPassword &&
    !submitting

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setSubmitting(true)
    setError(null)
    try {
      await changePassword({ currentPassword, newPassword })
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setVisible(false)
      toast.add({
        type: "success",
        title: "Password changed",
        description: "You've been signed out on your other devices.",
      })
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { message: err.message, code: err.code }
          : { message: "Couldn't change your password. Please try again." }
      )
    } finally {
      setSubmitting(false)
    }
  }

  const type = visible ? "text" : "password"

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <CardTitle>Password</CardTitle>
          <HelpTip
            topic="Password"
            content="Changing your password signs you out on every other device. You stay signed in here."
          />
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error && (
            <FormAlert variant="error">
              {error.message}
              {error.code === GOOGLE_ACCOUNT_WITHOUT_PASSWORD && (
                <>
                  {" "}
                  <Link href="/forgot-password" className="font-medium underline underline-offset-2">
                    Set a password
                  </Link>
                </>
              )}
            </FormAlert>
          )}

          <PasswordField
            label="Current password"
            id="current-password"
            type={type}
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />

          <div className="flex flex-col gap-2">
            <PasswordField
              label="New password"
              id="new-password"
              type={type}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <ul className="grid gap-1 text-xs sm:grid-cols-2">
              {PASSWORD_RULES.map((rule, i) => (
                <li
                  key={rule.label}
                  className={cn(
                    "flex items-center gap-1.5",
                    rulesMet[i] ? "text-foreground" : "text-muted-foreground"
                  )}
                >
                  {rulesMet[i] ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Circle className="size-3" />
                  )}
                  {rule.label}
                </li>
              ))}
            </ul>
            {tooLong && (
              <p className="text-xs text-destructive">That&apos;s too long — use at most 72 bytes.</p>
            )}
            {sameAsCurrent && (
              <p className="text-xs text-destructive">Choose a password different from your current one.</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <PasswordField
              label="Confirm new password"
              id="confirm-password"
              type={type}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            {mismatch && <p className="text-xs text-destructive">Passwords don&apos;t match.</p>}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={visible}
                onChange={(e) => setVisible(e.target.checked)}
                className="size-4 rounded border-border"
              />
              Show passwords
            </label>
            <Button type="submit" disabled={!canSubmit}>
              {submitting && <Spinner className="size-3.5" />}
              Change password
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
