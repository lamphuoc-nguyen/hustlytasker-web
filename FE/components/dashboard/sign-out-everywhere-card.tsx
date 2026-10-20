"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { getCurrentUser, logoutAllDevices } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { disconnectSocket } from "@/lib/socket"
import { clearDiscussionDrafts } from "@/lib/discussion-drafts"
import { clearCreateTaskDrafts } from "@/lib/create-task-draft"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"

export default function SignOutEverywhereCard() {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    setSubmitting(true)
    setError(null)
    try {
      // The endpoint only revokes sessions when the access token is still valid —
      // with an expired one it just clears this browser's cookies and answers 200
      // anyway. Any authenticated call renews the token first.
      const me = await getCurrentUser()
      await logoutAllDevices()
      disconnectSocket()
      clearDiscussionDrafts()
      // VQ-20: this user's unsent create-task forms go with the session.
      clearCreateTaskDrafts(me.data.id)
      router.replace("/login")
    } catch (err) {
      // The backend's message is Vietnamese.
      setError(apiErrorMessage(err, "Couldn't sign you out. Please try again."))
      setSubmitting(false)
      setConfirming(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-1.5">
          <CardTitle>Sessions</CardTitle>
          <HelpTip
            topic="Sessions"
            content="Signed in somewhere you no longer use? Sign out of every device at once, including this one."
          />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && <FormAlert variant="error">{error}</FormAlert>}
        {confirming ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-foreground">Sign out of all devices? You&apos;ll need to sign in again here too.</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={submitting} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button type="button" variant="destructive" disabled={submitting} onClick={handleSignOut}>
                {submitting && <Spinner className="size-3.5" />}
                Sign out everywhere
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
              Sign out of all devices
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
