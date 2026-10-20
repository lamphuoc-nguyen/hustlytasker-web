"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  RefreshCwIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, forgotPassword, resetPassword, verifyOtp } from "@/lib/api"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"

type Step = "email" | "otp" | "password" | "success"

const STEPS = [
  { step: 1, title: "Verify Email", description: "Enter your account email" },
  { step: 2, title: "Enter Code", description: "Enter the 6-digit code sent to your email" },
  { step: 3, title: "New Password", description: "Create a new secure password" },
] as const

const PASSWORD_CHECKS = [
  { re: /[a-z]/, label: "Lowercase letter" },
  { re: /[A-Z]/, label: "Uppercase letter" },
  { re: /[0-9]/, label: "Number" },
  { re: /[!@#$%^&*]/, label: "Special character (!@#$%^&*)" },
  { re: /.{8,}/, label: "At least 8 characters" },
]
const MIN_PASSWORD_SCORE = 3

function getPasswordScore(password: string) {
  return password ? PASSWORD_CHECKS.filter((c) => c.re.test(password)).length : 0
}

// Black/white-only strength bar — no colored stages, just filled vs. unfilled.
const RESEND_COOLDOWN_SECONDS = 60

// Design system: the one main action is lime with InkMain on it; fields are Surface with a Border hairline and focus
// in `ring` (PrimaryDeep).
const btnPrimary = "bg-primary text-primary-foreground hover:bg-primary/80"
const inputCls = "border-border bg-card text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50"

export default function ForgotPasswordClient() {
  const [step, setStep] = useState<Step>("email")
  const [isLoading, setIsLoading] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const [email, setEmail] = useState("")
  const [otp, setOtp] = useState("")
  const [resetToken, setResetToken] = useState<string | null>(null)
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false)
  const [countdown, setCountdown] = useState(0)

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  const pwScore = getPasswordScore(password)
  const activeStepNumber = step === "email" ? 1 : step === "otp" ? 2 : 3

  async function onSubmitEmail(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) {
      setFieldErrors({ email: "Email is required." })
      return
    }
    if (!/\S+@\S+\.\S+/.test(email)) {
      setFieldErrors({ email: "Enter a valid email." })
      return
    }
    setFieldErrors({})
    setApiError(null)
    setIsLoading(true)
    try {
      await forgotPassword({ email: email.trim() })
      setStep("otp")
      setCountdown(RESEND_COOLDOWN_SECONDS)
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  async function onSubmitOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{6}$/.test(otp)) {
      setFieldErrors({ otp: "Enter the 6-digit code." })
      return
    }
    setFieldErrors({})
    setApiError(null)
    setIsLoading(true)
    try {
      const res = await verifyOtp({ email: email.trim(), otp })
      setResetToken(res.data.resetToken)
      setStep("password")
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  async function resendOtp() {
    if (countdown > 0 || isLoading) return
    setApiError(null)
    setIsLoading(true)
    try {
      await forgotPassword({ email: email.trim() })
      setCountdown(RESEND_COOLDOWN_SECONDS)
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  async function onSubmitPassword(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!password) next.password = "Password is required."
    else if (password.length < 8) next.password = "Min. 8 characters."
    else if (pwScore < MIN_PASSWORD_SCORE)
      next.password = "Password is too weak. Add uppercase, lowercase, a number, and a symbol."
    if (confirmPassword !== password) next.confirmPassword = "Passwords don't match."
    if (Object.keys(next).length) {
      setFieldErrors(next)
      return
    }
    if (!resetToken) {
      setApiError("Your session expired — please request a new code.")
      setStep("email")
      return
    }
    setFieldErrors({})
    setApiError(null)
    setIsLoading(true)
    try {
      await resetPassword({ resetToken, newPassword: password })
      setStep("success")
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex w-full flex-1 items-center justify-center self-stretch bg-background">
      <div className="flex w-full max-w-5xl flex-col items-center gap-10 lg:flex-row lg:items-center lg:gap-16">
        {/* Left side: step overview */}
        <div className="flex flex-col justify-center lg:w-1/2">
          <div className="mb-6 flex items-center gap-1.5">
            <h2 className="text-3xl font-bold tracking-tight text-foreground font-heading">Account Recovery</h2>
            <HelpTip
              topic="Account Recovery"
              content={[
                "Securely reset your password in three simple steps.",
                "We'll send you a one-time code to verify your email, then you can set a new password for your account.",
              ]}
            />
          </div>
          <div className="space-y-4">
            {STEPS.map(({ step: n, title, description }) => (
              <div key={n} className="flex items-center gap-3">
                <div
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                    n <= activeStepNumber ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                >
                  {n < activeStepNumber ? <CheckIcon className="size-3.5" /> : n}
                </div>
                {/* Each step by name; what it asks for waits behind its (?) — the form on the right says it again. */}
                <div className="flex items-center gap-1.5">
                  <h3 className="font-medium text-foreground">{title}</h3>
                  <HelpTip topic={title} content={description} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right side: form */}
        <div className="w-full lg:w-1/2">
          <Card className="border border-border bg-card">
            <CardHeader className="border-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <CardTitle className="text-2xl text-foreground">Reset Password</CardTitle>
                  <HelpTip topic="Reset Password" content="Secure your account with a new password." />
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted">
                  <LockIcon className="h-5 w-5 text-foreground" />
                </div>
              </div>
              <Separator className="mt-6 bg-muted" />
            </CardHeader>

            <CardContent>
              {step === "email" && (
                <form method="post" onSubmit={onSubmitEmail} noValidate className="space-y-4">
                  <Alert className="border-border bg-muted/50 text-foreground">
                    <AlertDescription>
                      Enter the email address associated with your account. We&apos;ll send you a
                      verification code.
                    </AlertDescription>
                  </Alert>

                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="fp-email" className="text-foreground">
                        Email Address
                      </FieldLabel>
                      <div className="relative">
                        <Input
                          id="fp-email"
                          type="email"
                          autoComplete="email"
                          autoFocus
                          placeholder="name@example.com"
                          className={cn(inputCls, "pl-9")}
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value)
                            if (fieldErrors.email) setFieldErrors({})
                          }}
                          disabled={isLoading}
                          aria-invalid={!!fieldErrors.email}
                        />
                        <MailIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      </div>
                      {fieldErrors.email && <FieldError>{fieldErrors.email}</FieldError>}
                    </Field>
                  </FieldGroup>

                  {apiError && (
                    <Alert variant="destructive">
                      <AlertDescription>{apiError}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" className={cn("w-full", btnPrimary)} disabled={isLoading}>
                    {isLoading ? "Sending…" : "Send Verification Code"}
                    {!isLoading && <ArrowRightIcon className="ml-2 h-4 w-4" />}
                  </Button>
                </form>
              )}

              {step === "otp" && (
                <form method="post" onSubmit={onSubmitOtp} noValidate className="space-y-4">
                  <Alert className="border-border bg-muted/50 text-foreground">
                    <AlertDescription>
                      We&apos;ve sent a 6-digit verification code to{" "}
                      <span className="font-medium text-foreground">{email}</span>. Please check your
                      inbox and spam folder.
                    </AlertDescription>
                  </Alert>

                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="fp-otp" className="text-foreground">
                        Verification Code
                      </FieldLabel>
                      <Input
                        id="fp-otp"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoFocus
                        maxLength={6}
                        placeholder="123456"
                        className={cn(inputCls, "text-center text-lg tracking-widest")}
                        value={otp}
                        onChange={(e) => {
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                          if (fieldErrors.otp) setFieldErrors({})
                        }}
                        disabled={isLoading}
                        aria-invalid={!!fieldErrors.otp}
                      />
                      {fieldErrors.otp ? (
                        <FieldError>{fieldErrors.otp}</FieldError>
                      ) : (
                        <FieldDescription className="text-muted-foreground">
                          Enter the 6-digit code we sent to your email
                        </FieldDescription>
                      )}
                    </Field>
                  </FieldGroup>

                  {apiError && (
                    <Alert variant="destructive">
                      <AlertDescription>{apiError}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" className={cn("w-full", btnPrimary)} disabled={isLoading}>
                    {isLoading ? "Verifying…" : "Verify Code"}
                  </Button>

                  <div className="text-center">
                    <p className="text-sm text-muted-foreground">
                      Didn&apos;t receive the code?{" "}
                      {countdown > 0 ? (
                        <span>Resend in {countdown}s</span>
                      ) : (
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto p-0 text-sm text-foreground"
                          onClick={resendOtp}
                          disabled={isLoading}
                        >
                          Resend code
                          <RefreshCwIcon className="ml-1 h-3 w-3" />
                        </Button>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setStep("email")
                      setApiError(null)
                      setFieldErrors({})
                    }}
                    className="w-full text-center text-sm font-medium text-muted-foreground hover:text-foreground"
                  >
                    Use a different email
                  </button>
                </form>
              )}

              {step === "password" && (
                <form method="post" onSubmit={onSubmitPassword} noValidate className="space-y-4">
                  <div className="mb-4 text-sm text-muted-foreground">
                    Create a strong password with a mix of letters, numbers, and symbols.
                  </div>

                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="fp-password" className="text-foreground">
                        New Password
                      </FieldLabel>
                      <div className="relative">
                        <Input
                          id="fp-password"
                          type={isPasswordVisible ? "text" : "password"}
                          autoComplete="new-password"
                          autoFocus
                          placeholder="••••••••"
                          className={cn(inputCls, "pr-10")}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value)
                            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: "" }))
                          }}
                          disabled={isLoading}
                          aria-invalid={!!fieldErrors.password}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute top-0 right-0 h-full px-3 py-2 text-muted-foreground hover:bg-transparent hover:text-foreground"
                          onClick={() => setIsPasswordVisible((v) => !v)}
                        >
                          {isPasswordVisible ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                          <span className="sr-only">Toggle password visibility</span>
                        </Button>
                      </div>

                      <div className="mt-1 flex gap-1.5">
                        {PASSWORD_CHECKS.map((_, i) => (
                          <div
                            key={i}
                            className={cn(
                              "h-1.5 flex-1 rounded-full transition-colors duration-300",
                              i < pwScore ? "bg-foreground" : "bg-muted"
                            )}
                          />
                        ))}
                      </div>

                      {fieldErrors.password ? (
                        <FieldError>{fieldErrors.password}</FieldError>
                      ) : (
                        <FieldDescription className="text-muted-foreground">
                          Must have at least 8 characters with uppercase, lowercase, and a number
                        </FieldDescription>
                      )}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="fp-confirm-password" className="text-foreground">
                        Confirm Password
                      </FieldLabel>
                      <div className="relative">
                        <Input
                          id="fp-confirm-password"
                          type={isConfirmPasswordVisible ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="••••••••"
                          className={cn(inputCls, "pr-10")}
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value)
                            if (fieldErrors.confirmPassword)
                              setFieldErrors((prev) => ({ ...prev, confirmPassword: "" }))
                          }}
                          disabled={isLoading}
                          aria-invalid={!!fieldErrors.confirmPassword}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute top-0 right-0 h-full px-3 py-2 text-muted-foreground hover:bg-transparent hover:text-foreground"
                          onClick={() => setIsConfirmPasswordVisible((v) => !v)}
                        >
                          {isConfirmPasswordVisible ? (
                            <EyeOffIcon className="h-4 w-4" />
                          ) : (
                            <EyeIcon className="h-4 w-4" />
                          )}
                          <span className="sr-only">Toggle confirm password visibility</span>
                        </Button>
                      </div>
                      {fieldErrors.confirmPassword && <FieldError>{fieldErrors.confirmPassword}</FieldError>}
                    </Field>
                  </FieldGroup>

                  {apiError && (
                    <Alert variant="destructive">
                      <AlertDescription>{apiError}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" className={cn("w-full", btnPrimary)} disabled={isLoading}>
                    {isLoading ? "Saving…" : "Reset Password"}
                  </Button>
                </form>
              )}

              {step === "success" && (
                <div className="space-y-6 py-4 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary">
                    <CheckIcon className="h-8 w-8 text-primary-foreground" strokeWidth={2.5} />
                  </div>
                  <div>
                    <h3 className="text-xl font-medium text-foreground">Password Reset Successful</h3>
                    {/* Security news stays printed; "sign in with your new password" is the button below. */}
                    <p className="mt-2 text-muted-foreground">
                      Your password has been updated. All other sessions have been signed out.
                    </p>
                  </div>
                  <Link href="/login" className={cn("flex w-full items-center justify-center rounded-lg py-2 text-sm font-medium", btnPrimary)}>
                    Sign in
                  </Link>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex justify-center border-border p-6">
              {step !== "success" && (
                <p className="text-sm text-muted-foreground">
                  Remember your password?{" "}
                  <Link href="/login" className="font-medium text-foreground hover:underline">
                    Sign in
                  </Link>
                </p>
              )}
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  )
}
