"use client"

import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { CheckIcon, Loader2Icon, MailIcon, MailWarningIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { verifyEmail } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"

type Status = "pending" | "verifying" | "success" | "error"

// Design system: the one main action is lime with InkMain on it.
const btnPrimary = "bg-primary text-primary-foreground hover:bg-primary/80"

export default function VerifyEmailClient() {
  // The emailed link's token, read straight from the URL. It was state filled in by
  // an effect, which meant the first paint always claimed there was no token — so
  // someone arriving from the email saw "Check your inbox" flash before the button.
  const token = useSearchParams().get("token")
  const [status, setStatus] = useState<Status>("pending")
  const [error, setError] = useState<string | null>(null)

  async function handleVerify() {
    if (!token) return
    setStatus("verifying")
    setError(null)
    try {
      await verifyEmail(token)
      setStatus("success")
    } catch (err) {
      setError(apiErrorMessage(err, "Something went wrong. Please try again."))
      setStatus("error")
    }
  }

  // No token in the URL — the user landed here without clicking the emailed link yet.
  if (token === null) {
    return (
      <VerifyEmailLayout
        icon={<MailIcon className="h-6 w-6 text-foreground" />}
        title="Check your inbox"
        description="We sent a verification link to your email address. Click the link there to confirm your account."
      >
        <BackToLogin />
      </VerifyEmailLayout>
    )
  }

  if (status === "success") {
    return (
      <VerifyEmailLayout
        icon={<CheckIcon className="h-6 w-6 text-primary-foreground" strokeWidth={2.5} />}
        iconClassName="bg-primary"
        title="Email verified"
        description="Your account is ready. You can now sign in with your email and password."
      >
        <Link href="/login" className={cn("flex w-full items-center justify-center rounded-lg py-2 text-sm font-medium", btnPrimary)}>
          Continue to login
        </Link>
      </VerifyEmailLayout>
    )
  }

  if (status === "error") {
    return (
      <VerifyEmailLayout
        icon={<MailWarningIcon className="h-6 w-6 text-foreground" />}
        title="Verification failed"
        description={error ?? "This link is invalid or has expired."}
      >
        <Link href="/login" className={cn("flex w-full items-center justify-center rounded-lg py-2 text-sm font-medium", btnPrimary)}>
          Back to login
        </Link>
      </VerifyEmailLayout>
    )
  }

  return (
    <VerifyEmailLayout
      icon={<MailIcon className="h-6 w-6 text-foreground" />}
      title="Verify your email"
      description="Click the button below to confirm your email address and finish setting up your account."
    >
      <Button
        onClick={handleVerify}
        disabled={status === "verifying"}
        className={cn("w-full", btnPrimary)}
      >
        {status === "verifying" && <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />}
        {status === "verifying" ? "Verifying…" : "Verify email"}
      </Button>
      <BackToLogin />
    </VerifyEmailLayout>
  )
}

function BackToLogin() {
  return (
    <Link href="/login" className="text-sm font-medium text-muted-foreground hover:text-foreground">
      Back to login
    </Link>
  )
}

function VerifyEmailLayout({
  icon,
  iconClassName,
  title,
  description,
  children,
}: {
  icon: React.ReactNode
  iconClassName?: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6 text-center">
      <div className={cn("flex h-14 w-14 items-center justify-center rounded-full bg-muted", iconClassName)}>
        {icon}
      </div>
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex w-full flex-col items-center gap-4">{children}</div>
    </div>
  )
}
