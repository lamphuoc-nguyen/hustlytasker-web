"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import Script from "next/script"
import { useRouter, useSearchParams } from "next/navigation"

import { Card } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"

interface PaddleEvent {
  name?: string
}

interface PaddleGlobal {
  Environment: { set: (environment: string) => void }
  Initialize: (options: { token: string; eventCallback?: (event: PaddleEvent) => void }) => void
}

declare global {
  interface Window {
    Paddle?: PaddleGlobal
  }
}

/** Paddle client-side token (not the API key). Required for checkout to open. */
const PADDLE_CLIENT_TOKEN = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
/** "sandbox" (default) or "production" — must match the backend's PADDLE_ENVIRONMENT. */
const PADDLE_ENVIRONMENT = process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT ?? "sandbox"

function CheckoutMessage({ children }: { children: React.ReactNode }) {
  return (
    <Card className="flex max-w-md flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground">
      {children}
      <Link href="/dashboard/settings/billing" className="font-medium text-foreground underline underline-offset-2">
        Back to billing
      </Link>
    </Card>
  )
}

function CheckoutContent() {
  const router = useRouter()
  const transactionId = useSearchParams().get("_ptxn")
  const [failed, setFailed] = useState(false)

  if (!transactionId) {
    return <CheckoutMessage>This checkout link is missing its transaction.</CheckoutMessage>
  }
  if (!PADDLE_CLIENT_TOKEN) {
    return <CheckoutMessage>Payments aren&apos;t configured for this site yet.</CheckoutMessage>
  }
  const token = PADDLE_CLIENT_TOKEN

  return (
    <>
      <Script
        src="https://cdn.paddle.com/paddle/v2/paddle.js"
        strategy="afterInteractive"
        onError={() => setFailed(true)}
        onLoad={() => {
          const paddle = window.Paddle
          if (!paddle) {
            setFailed(true)
            return
          }
          if (PADDLE_ENVIRONMENT === "sandbox") paddle.Environment.set("sandbox")
          // With `_ptxn` in the URL, Paddle.js opens the checkout for that transaction by itself once initialized.
          paddle.Initialize({
            token,
            eventCallback: (event) => {
              if (event.name === "checkout.completed") {
                router.replace("/dashboard/settings/billing?checkout=success")
              }
            },
          })
        }}
      />
      {failed ? (
        <CheckoutMessage>Couldn&apos;t load the secure checkout. Check your connection and try again.</CheckoutMessage>
      ) : (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Opening secure checkout...
        </div>
      )}
    </>
  )
}

/**
 * The page PADDLE_CHECKOUT_URL and Paddle's "default payment link" point at. The backend's checkout call returns
 * this URL plus `?_ptxn=txn_…`; Paddle.js takes it from there.
 *
 * Public on purpose (outside the dashboard, which sends a signed-out visitor to /login): Paddle also emails customers
 * `_ptxn` links to this page — e.g. to update a card while a renewal is past due — and they may not be signed in.
 */
export default function PaddleCheckoutPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Suspense fallback={<Spinner className="size-5" />}>
        <CheckoutContent />
      </Suspense>
    </div>
  )
}
