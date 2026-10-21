"use client"

import { useEffect, useId, useState } from "react"
import { Lock, Users } from "lucide-react"

import { ApiError, getHqBoardAccess, getProfileMembers, setHqBoardAccess } from "@/lib/api"
import type { HqBoardAccess, HqBoardVisibility, ProfileMemberResponse } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import HqPersonAvatar from "@/components/dashboard/hq/hq-person-avatar"
import { hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"

const memberName = (m: ProfileMemberResponse) => m.displayName || m.username

/**
 * VX-R14 — who may open one HQ board. Scoped to this board and named after it, because the settings that look like
 * this elsewhere belong to the whole agency and the two must not be mistaken for each other.
 *
 * <p>Three things the screen has to say out loud, because each is a way people misread a permission: "everyone" keeps
 * including people who join later; a members-only board is still open to the agency's admins; and there is no
 * "hide from" rule at all, so the list here is the whole answer.
 */
export default function HqBoardAccessDialog({
  profileId,
  boardId,
  boardName,
  onClose,
  onSaved,
}: {
  profileId: string
  boardId: string
  boardName: string
  onClose: () => void
  /** The board's new scope, so the page it was opened from can show it without refetching everything. */
  onSaved: (access: HqBoardAccess) => void
}) {
  const [access, setAccess] = useState<HqBoardAccess | null>(null)
  const [team, setTeam] = useState<ProfileMemberResponse[]>([])
  const [visibility, setVisibility] = useState<HqBoardVisibility>("TEAM")
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([getHqBoardAccess(profileId, boardId), getProfileMembers(profileId)])
      .then(([accessRes, teamRes]) => {
        if (cancelled) return
        setAccess(accessRes.data)
        setVisibility(accessRes.data.visibility)
        setChosen(new Set(accessRes.data.members.map((m) => m.id)))
        setTeam(teamRes.data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(hqErrorMessage(err, "Couldn't load who can open this board."))
      })
    return () => {
      cancelled = true
    }
  }, [profileId, boardId])

  const alwaysIds = new Set((access?.alwaysAllowed ?? []).map((p) => p.id))
  // The people the list doesn't decide: they're shown as already in, never as a checkbox that does nothing.
  const pickable = team.filter((m) => !alwaysIds.has(m.userId))
  const canEdit = access?.canEdit ?? false

  async function save() {
    setSaving(true)
    setSaveError(null)
    try {
      const { data } = await setHqBoardAccess(profileId, boardId, {
        visibility,
        memberIds: visibility === "MEMBERS" ? [...chosen] : [],
      })
      setAccess(data)
      onSaved(data)
      toast.add({
        type: "success",
        title: data.visibility === "TEAM" ? "Open to the whole team" : "Saved — this board is members only",
      })
      onClose()
    } catch (err) {
      setSaveError(err instanceof ApiError ? hqErrorMessage(err, "Couldn't save.") : "Couldn't save.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Board access</DialogTitle>
          <DialogDescription>{boardName} · Members</DialogDescription>
        </DialogHeader>

        {loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : !access ? (
          <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Spinner className="size-4" /> Loading…
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <ScopeOption
                label="Everyone on the team"
                description="Current and future agency members can open this board."
                selected={visibility === "TEAM"}
                disabled={!canEdit}
                onSelect={() => setVisibility("TEAM")}
              />
              <ScopeOption
                label="Specific members"
                description="Agency Owners and Admins keep access to manage this board, and so does whoever created it."
                selected={visibility === "MEMBERS"}
                disabled={!canEdit}
                onSelect={() => setVisibility("MEMBERS")}
              />
              {/* The one thing on the wireframe the product deliberately doesn't have — with the reason, so nobody
                  waits for it to appear. */}
              <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 opacity-70">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="flex flex-col">
                  <span className="flex items-center gap-1.5">
                    <span className="text-sm font-medium">Hide from specific people</span>
                    <HelpTip
                      topic="Hide from specific people"
                      content="Access here is one list and nothing subtracts from it — a deny rule layered on an allow list is what makes effective access impossible to predict."
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">Not built, on purpose.</span>
                </span>
              </div>
            </div>

            {visibility === "MEMBERS" && (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium">Members</span>
                {pickable.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Everyone else in the agency is an agency Owner or Admin, so they can open it either way.
                  </p>
                ) : (
                  <ul className="flex max-h-56 flex-col overflow-y-auto rounded-lg border border-border">
                    {pickable.map((m) => (
                      <li key={m.userId}>
                        <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-muted">
                          <input
                            type="checkbox"
                            checked={chosen.has(m.userId)}
                            disabled={!canEdit}
                            onChange={(e) =>
                              setChosen((current) => {
                                const next = new Set(current)
                                if (e.target.checked) next.add(m.userId)
                                else next.delete(m.userId)
                                return next
                              })
                            }
                          />
                          <span className="min-w-0 flex-1 truncate text-sm">{memberName(m)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Effective access, not just the list: the people who get in whatever the list says are named. */}
            <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-2.5">
              <div className="flex items-center gap-1.5">
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <Users className="size-3.5" aria-hidden="true" />
                  Who can open it
                </span>
                {visibility === "TEAM" && <HelpTip topic="Who can open it" content="Including anyone who joins later." />}
              </div>
              {visibility === "TEAM" ? (
                <span className="text-xs text-muted-foreground">Everyone on the agency&apos;s team</span>
              ) : (
                <>
                  <span className="text-xs text-muted-foreground">
                    {chosen.size} chosen, plus {access.alwaysAllowed.length}{" "}
                    {access.alwaysAllowed.length === 1 ? "person who" : "people who"} can always open it:
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {access.alwaysAllowed.map((p) => (
                      <span key={p.id} className="flex items-center gap-1 text-xs text-muted-foreground">
                        <HqPersonAvatar person={p} title={p.name} />
                        {p.name}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </div>

            {!canEdit && (
              <p className="text-xs text-muted-foreground">
                Only the board&apos;s creator and the agency&apos;s Owners and Admins change this.
              </p>
            )}
            {saveError && <p className="text-sm text-destructive">{saveError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" disabled={!canEdit || saving} className="gap-2" onClick={() => void save()}>
                {saving && <Spinner className="size-4" />}
                Save changes
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ScopeOption({
  label,
  description,
  selected,
  disabled,
  onSelect,
}: {
  label: string
  /** What the option means — in the label's help tip, and kept as the radio's accessible description. */
  description: string
  selected: boolean
  disabled: boolean
  onSelect: () => void
}) {
  const id = useId()
  return (
    // The whole card selects the option: the label stretches over it, and the (?) sits above the stretch.
    <div
      className={cn(
        "relative flex items-center gap-2 rounded-lg border p-3",
        selected ? "border-primary bg-primary/5" : "border-border",
        disabled && "opacity-70"
      )}
    >
      <input
        id={id}
        type="radio"
        name="hq-board-visibility"
        checked={selected}
        disabled={disabled}
        onChange={onSelect}
        aria-describedby={`${id}-help`}
      />
      <div className="flex min-w-0 items-center gap-1.5">
        <label
          htmlFor={id}
          className={cn(
            "text-sm font-medium after:absolute after:inset-0 after:rounded-lg",
            disabled ? "cursor-not-allowed" : "cursor-pointer"
          )}
        >
          {label}
        </label>
        <HelpTip topic={label} content={description} descriptionId={`${id}-help`} className="z-10" />
      </div>
    </div>
  )
}
