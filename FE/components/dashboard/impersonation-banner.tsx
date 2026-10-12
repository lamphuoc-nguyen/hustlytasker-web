"use client"

import { useState } from "react"
import { Eye } from "lucide-react"

import { notifyIdentityChanged } from "@/lib/identity-events"
import { ApiError, revertImpersonation } from "@/lib/api"
import type { ImpersonatorInfo } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/** Shown on every dashboard page while a system admin is viewing as someone else. */
export default function ImpersonationBanner({
  viewingAs,
  impersonator,
}: {
  viewingAs: string
  impersonator: ImpersonatorInfo
}) {
  const [returning, setReturning] = useState(false)

  async function handleReturn() {
    setReturning(true)
    try {
      await revertImpersonation()
      notifyIdentityChanged()
      // A full load on purpose, not router.push: every loaded hook still holds the impersonated user's data.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/dashboard")
    } catch (err) {
      // 401: the impersonation session is already gone — the login page is the only way back.
      if (err instanceof ApiError && err.status === 401) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login")
        return
      }
      toast.add({
        type: "error",
        title: "Couldn't return to your account",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
      setReturning(false)
    }
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 bg-amber-400 px-4 py-2 text-sm text-amber-950"
    >
      <Eye className="size-4 shrink-0" aria-hidden="true" />
      <span>
        You&apos;re viewing as <strong>{viewingAs}</strong>, signed in as{" "}
        {impersonator.displayName || impersonator.username}.
      </span>
      <Button
        size="sm"
        variant="outline"
        className="h-7 border-amber-950/30 bg-amber-50 text-amber-950 hover:bg-amber-100 hover:text-amber-950"
        disabled={returning}
        onClick={handleReturn}
      >
        {returning && <Spinner className="size-3.5" />}
        Return to your account
      </Button>
    </div>
  )
}
