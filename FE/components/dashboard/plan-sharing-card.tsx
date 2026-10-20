"use client"

import { useEffect, useState } from "react"
import { UsersRound } from "lucide-react"

import { ApiError, addPlanPoolMember, getEntitlements, removePlanPoolMember } from "@/lib/api"
import type { EntitlementsResponse, ProfileResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const POOL_ERROR_MESSAGES: Record<number, string> = {
  1268: "This team doesn't have a plan to share.",
  1273: "Adding that team would go over your plan's seats. Buy more seats or upgrade first.",
  1277: "All of your plan's team slots are in use.",
  1278: "That team already has its own plan or shares another one.",
}

function poolErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "Too many changes in a short time. Try again later."
  if (err.code !== undefined && POOL_ERROR_MESSAGES[err.code]) return POOL_ERROR_MESSAGES[err.code]
  if (err.status === 404) return "That team isn't sharing this plan."
  return err.message || fallback
}

/**
 * Plans that include several teams can be shared with other teams you own. There's no endpoint that lists who
 * shares the plan, so each team's own entitlements are read: a team that has a plan it doesn't own is sharing one
 * (most likely this one).
 */
export default function PlanSharingCard({
  ownerProfileId,
  planLabel,
  profilesIncluded,
  otherProfiles,
}: {
  ownerProfileId: string
  planLabel: string
  /** Teams the plan covers, this one included. */
  profilesIncluded: number
  /** Other teams the current user owns. */
  otherProfiles: ProfileResponse[]
}) {
  const [states, setStates] = useState<Record<string, EntitlementsResponse | null>>({})
  const [loading, setLoading] = useState(otherProfiles.length > 0)
  const [reloadKey, setReloadKey] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)

  const otherIds = otherProfiles.map((p) => p.id).join(",")

  useEffect(() => {
    if (!otherIds) return
    let cancelled = false
    const ids = otherIds.split(",")
    Promise.all(
      ids.map((id) =>
        getEntitlements(id)
          .then(({ data }) => [id, data] as const)
          .catch(() => [id, null] as const)
      )
    ).then((results) => {
      if (cancelled) return
      setStates(Object.fromEntries(results))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [otherIds, reloadKey])

  async function change(profile: ProfileResponse, action: "add" | "remove") {
    setBusyId(profile.id)
    try {
      if (action === "add") {
        await addPlanPoolMember(ownerProfileId, profile.id)
        toast.add({ type: "success", title: `${profile.name} now shares your ${planLabel} plan` })
      } else {
        await removePlanPoolMember(ownerProfileId, profile.id)
        toast.add({ type: "success", title: `${profile.name} no longer shares your plan` })
      }
      setReloadKey((k) => k + 1)
    } catch (err) {
      toast.add({
        type: "error",
        title: action === "add" ? `Couldn't add ${profile.name}` : `Couldn't remove ${profile.name}`,
        description: poolErrorMessage(err, "Please try again."),
      })
    } finally {
      setBusyId(null)
    }
  }

  const sharingCount = Object.values(states).filter((s) => s?.hasSubscription && !s.isOwner).length

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-start gap-2">
        <UsersRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Share this plan with your other teams</h2>
            <HelpTip
              topic="Share this plan with your other teams"
              content="Only teams you own can be added, and everyone's seats count toward the plan."
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {planLabel} covers up to {profilesIncluded} teams, including this one.
          </p>
        </div>
      </div>

      {otherProfiles.length === 0 ? (
        <p className="text-sm text-muted-foreground">You don&apos;t own any other teams yet.</p>
      ) : loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Checking your teams...
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {otherProfiles.map((profile) => {
            const state = states[profile.id]
            const busy = busyId === profile.id
            let status: React.ReactNode
            let action: React.ReactNode = null
            if (state === null || state === undefined) {
              status = <span className="text-xs text-muted-foreground">Couldn&apos;t check this team</span>
            } else if (state.hasSubscription && state.isOwner) {
              status = <Badge variant="secondary">Has its own plan</Badge>
            } else if (state.hasSubscription) {
              status = <Badge variant="outline">Shares a plan</Badge>
              action = (
                <Button variant="ghost" size="sm" disabled={busyId !== null} onClick={() => void change(profile, "remove")}>
                  {busy && <Spinner className="size-3.5" />}
                  Remove
                </Button>
              )
            } else {
              status = <span className="text-xs text-muted-foreground">No plan</span>
              action = (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyId !== null || sharingCount + 1 >= profilesIncluded}
                  title={sharingCount + 1 >= profilesIncluded ? "All team slots are in use" : undefined}
                  onClick={() => void change(profile, "add")}
                >
                  {busy && <Spinner className="size-3.5" />}
                  Share plan
                </Button>
              )
            }
            return (
              <div key={profile.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{profile.name}</p>
                {status}
                {action}
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}
