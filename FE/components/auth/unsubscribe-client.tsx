"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { BellIcon, BellOffIcon, Loader2Icon, MailWarningIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { ApiError, confirmNotificationUnsubscribe, previewNotificationUnsubscribe } from "@/lib/api"
import { Button } from "@/components/ui/button"

type Status = "loading" | "subscribed" | "unsubscribing" | "unsubscribed" | "error"

// Design system: the one main action is lime with InkMain on it.
const btnPrimary = "bg-primary text-primary-foreground hover:bg-primary/80"

export default function UnsubscribeClient() {
  // Read from the URL rather than copied into state by an effect, which is why
  // "is the token known yet?" no longer needs a third `undefined` state.
  const token = useSearchParams().get("token")
  const [status, setStatus] = useState<Status>("loading")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    previewNotificationUnsubscribe(token)
      .then((res) => {
        if (!cancelled) setStatus(res.data.emailEnabled ? "subscribed" : "unsubscribed")
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
        setStatus("error")
      })
    return () => {
      cancelled = true
    }
  }, [token])

  async function handleUnsubscribe() {
    if (!token) return
    setStatus("unsubscribing")
    setError(null)
    try {
      await confirmNotificationUnsubscribe(token)
      setStatus("unsubscribed")
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "An unexpected error occurred. Please try again.")
      setStatus("error")
    }
  }

  if (token && status === "loading") {
    return (
      <UnsubscribeLayout
        icon={<Loader2Icon className="h-6 w-6 animate-spin text-foreground" />}
        title="Checking your link…"
        description="One moment."
      />
    )
  }

  if (!token || status === "error") {
    return (
      <UnsubscribeLayout
        icon={<MailWarningIcon className="h-6 w-6 text-foreground" />}
        title="Link not working"
        description={
          !token
            ? "This unsubscribe link is missing its token. Try opening it again from the original email."
            : (error ?? "This link is invalid or has expired.")
        }
      >
        <Link href="/login" className={cn("flex w-full items-center justify-center rounded-lg py-2 text-sm font-medium", btnPrimary)}>
          Back to login
        </Link>
      </UnsubscribeLayout>
    )
  }

  if (status === "unsubscribed") {
    return (
      <UnsubscribeLayout
        icon={<BellOffIcon className="h-6 w-6 text-primary-foreground" />}
        iconClassName="bg-primary"
        title="You're unsubscribed"
        description="You won't receive notification emails from HustlyTasker anymore."
      >
        <Link
          href="/dashboard/notifications/preferences"
          className="text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          Manage notification settings
        </Link>
      </UnsubscribeLayout>
    )
  }

  // status === "subscribed" | "unsubscribing"
  return (
    <UnsubscribeLayout
      icon={<BellIcon className="h-6 w-6 text-foreground" />}
      title="Unsubscribe from emails"
      description="You're currently getting notification emails from HustlyTasker. Turn them off below."
    >
      <Button onClick={handleUnsubscribe} disabled={status === "unsubscribing"} className={cn("w-full", btnPrimary)}>
        {status === "unsubscribing" && <Loader2Icon className="mr-2 h-4 w-4 animate-spin" />}
        {status === "unsubscribing" ? "Unsubscribing…" : "Unsubscribe"}
      </Button>
      <Link
        href="/dashboard/notifications/preferences"
        className="text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        Manage settings instead
      </Link>
    </UnsubscribeLayout>
  )
}

function UnsubscribeLayout({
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
  children?: React.ReactNode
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
      {children && <div className="flex w-full flex-col items-center gap-4">{children}</div>}
    </div>
  )
}
