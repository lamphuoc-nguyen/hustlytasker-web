"use client"

import { useEffect, useRef, useState } from "react"
import { AlertTriangle, Box, ImageIcon, RotateCcw, Trash2, Upload } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { IMAGE_MAX_BYTES, UPLOAD_IMAGE_TYPES, UPLOAD_IMAGE_TYPES_LABEL, checkImageUpload } from "@/lib/image-upload"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  ApiError,
  deleteProfile,
  getProfileSettings,
  getTrashedProfiles,
  restoreProfile,
  updateProfileSettings,
  uploadProfileBanner,
  uploadProfileLogo,
} from "@/lib/api"
import type { ProfileSettingsResponse, ProfileTrashResponse, UpdateProfileSettingsRequest } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

/** Editing caps names at 50 characters, even though creating a team allows 100. */
const NAME_MAX = 50
const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
/** Only where the colour picker starts — nothing is saved until the owner picks a colour. */
const PICKER_START = "#4f46e5"

const inputClass =
  "h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 read-only:bg-muted/50 read-only:text-muted-foreground"

// Backend messages are Vietnamese; map the codes these endpoints return.
const TEAM_ERROR_MESSAGES: Record<number, string> = {
  1102: "Only the agency Owner can do that.",
  1224: "That agency isn't in the trash.",
  1225: "That agency's 30 days are up, so it can't be restored.",
  1226: "You can't delete your only agency.",
  1227: "This agency is in the trash.",
  1233: "There's nothing to save.",
  1234: "Enter an agency name.",
  1235: "Agency names can be at most 50 characters.",
  1242: `That image can't be used. Use a ${UPLOAD_IMAGE_TYPES_LABEL} image within the size limit.`,
  1243: "That image couldn't be processed. Try a different one.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
}

function teamErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "The server is busy processing images. Try again in a moment."
  return (err.code !== undefined && TEAM_ERROR_MESSAGES[err.code]) || err.message
}

/** `#abc` → `#aabbcc`: `<input type="color">` only accepts the long form. */
function toLongHex(hex: string): string {
  const lower = hex.toLowerCase()
  if (lower.length !== 4) return lower
  return `#${lower
    .slice(1)
    .split("")
    .map((c) => c + c)
    .join("")}`
}

export default function TeamSettingsView() {
  const { profile, loading, error, reload } = useActiveWorkspace()

  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        {profile && <p className="text-xs text-muted-foreground">{profile.name}</p>}
        <h1 className="font-heading text-2xl font-semibold text-foreground">Agency settings</h1>
      </div>
      {profile ? <TeamSettingsPanel key={profile.id} profileId={profile.id} /> : <NoProfile />}
      <DeletedTeamsCard />
    </div>
  )
}

function TeamSettingsPanel({ profileId }: { profileId: string }) {
  const { reload, updateProfile } = useActiveWorkspace()
  const [settings, setSettings] = useState<ProfileSettingsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [name, setName] = useState("")
  // "" = the default colour.
  const [accent, setAccent] = useState("")
  const [saving, setSaving] = useState(false)
  const [busyImage, setBusyImage] = useState<"logo" | "banner" | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmName, setConfirmName] = useState("")
  const [deleting, setDeleting] = useState(false)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    getProfileSettings(profileId)
      .then(({ data }) => {
        if (cancelled) return
        setSettings(data)
        setName(data.name)
        setAccent(data.portalAccent ?? "")
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(teamErrorMessage(err, "Couldn't load agency settings."))
      })
    return () => {
      cancelled = true
    }
  }, [profileId, reloadKey])

  if (!settings) {
    return loadError ? (
      <FormAlert variant="error">
        {loadError}{" "}
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="font-medium underline underline-offset-2"
        >
          Try again
        </button>
      </FormAlert>
    ) : (
      <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
        <Spinner className="size-4" />
        Loading…
      </Card>
    )
  }

  const current = settings
  const isOwner = current.callerRole === "OWNER"
  const trimmedName = name.trim()
  const accentValue = accent.trim()
  const nameChanged = trimmedName !== current.name
  const accentChanged = (accentValue || null) !== (current.portalAccent ?? null)
  // The backend silently resets an invalid colour instead of rejecting it, so catch typos here.
  const accentInvalid = accentValue !== "" && !HEX_PATTERN.test(accentValue)
  const nameInvalid = trimmedName.length === 0 || trimmedName.length > NAME_MAX
  const dirty = nameChanged || accentChanged
  const canSave = isOwner && dirty && !nameInvalid && !accentInvalid && !saving

  function applySettings(next: ProfileSettingsResponse) {
    setSettings(next)
    updateProfile(next.id, { name: next.name, logoUrl: next.logoUrl, bannerUrl: next.bannerUrl })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!canSave) return
    const payload: UpdateProfileSettingsRequest = {}
    if (nameChanged) payload.name = trimmedName
    if (accentChanged) payload.portalAccent = accentValue || null
    setSaving(true)
    try {
      const { data } = await updateProfileSettings(profileId, payload)
      applySettings(data)
      setName(data.name)
      setAccent(data.portalAccent ?? "")
      toast.add({ type: "success", title: "Agency settings saved" })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't save", description: teamErrorMessage(err, "Please try again.") })
    } finally {
      setSaving(false)
    }
  }

  async function uploadImage(kind: "logo" | "banner", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset so picking the same file again still fires onChange.
    e.target.value = ""
    if (!file) return
    const problem = checkImageUpload(file, kind === "logo" ? IMAGE_MAX_BYTES.teamLogo : IMAGE_MAX_BYTES.teamBanner)
    if (problem) {
      toast.add({ type: "error", title: "Can't use that image", description: problem })
      return
    }
    setBusyImage(kind)
    try {
      const upload = kind === "logo" ? uploadProfileLogo : uploadProfileBanner
      const { data } = await upload(profileId, file)
      applySettings(data)
      toast.add({ type: "success", title: kind === "logo" ? "Logo updated" : "Banner updated" })
    } catch (err) {
      toast.add({
        type: "error",
        title: kind === "logo" ? "Couldn't upload the logo" : "Couldn't upload the banner",
        description: teamErrorMessage(err, "Please try again."),
      })
    } finally {
      setBusyImage(null)
    }
  }

  async function removeImage(kind: "logo" | "banner") {
    setBusyImage(kind)
    try {
      const { data } = await updateProfileSettings(profileId, kind === "logo" ? { logoUrl: null } : { bannerUrl: null })
      applySettings(data)
      toast.add({ type: "success", title: kind === "logo" ? "Logo removed" : "Banner removed" })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't remove it", description: teamErrorMessage(err, "Please try again.") })
    } finally {
      setBusyImage(null)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      await deleteProfile(profileId)
      setDeleteOpen(false)
      toast.add({
        type: "success",
        title: `"${current.name}" moved to trash`,
        description: "You can restore it from Deleted agencies below for 30 days.",
      })
      // Its workspaces are suspended now — pick up whichever team becomes active.
      reload()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the agency",
        description: teamErrorMessage(err, "Please try again."),
      })
    } finally {
      setDeleting(false)
    }
  }

  const imageButtons = (kind: "logo" | "banner", hasImage: boolean) =>
    isOwner && (
      <div className="flex shrink-0 gap-2">
        {hasImage && (
          <Button variant="ghost" size="sm" disabled={busyImage !== null} onClick={() => removeImage(kind)}>
            Remove
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={busyImage !== null}
          onClick={() => (kind === "logo" ? logoInputRef : bannerInputRef).current?.click()}
        >
          <Upload className="size-3.5" />
          {hasImage ? "Replace" : "Upload"}
        </Button>
      </div>
    )

  return (
    <>
      {!isOwner && (
        <p className="text-xs text-muted-foreground">Only the agency Owner can change these settings.</p>
      )}

      <Card className="overflow-hidden p-0">
        <div className="relative aspect-[3/1] w-full bg-muted/60">
          {current.bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.bannerUrl} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImageIcon className="size-8" strokeWidth={1.5} />
            </div>
          )}
          {busyImage === "banner" && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60">
              <Spinner className="size-6" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Banner</h2>
            <HelpTip topic="Banner" content={`${UPLOAD_IMAGE_TYPES_LABEL}, up to 10 MB. Cropped to 1500 × 500.`} />
          </div>
          {imageButtons("banner", Boolean(current.bannerUrl))}
        </div>

        <div className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-4">
          <div className="relative">
            <Avatar className="size-16 rounded-xl">
              <AvatarImage src={current.logoUrl ?? undefined} alt={current.name} className="rounded-xl" />
              <AvatarFallback className="rounded-xl text-base">{getInitials(current.name)}</AvatarFallback>
            </Avatar>
            {busyImage === "logo" && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-background/60">
                <Spinner className="size-5" />
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <h2 className="text-sm font-semibold text-foreground">Logo</h2>
            <HelpTip topic="Logo" content={`${UPLOAD_IMAGE_TYPES_LABEL}, up to 5 MB. Cropped to a square.`} />
          </div>
          {imageButtons("logo", Boolean(current.logoUrl))}
        </div>

        <form onSubmit={save} className="flex flex-col gap-4 px-5 py-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="team-name" className="text-sm font-medium text-foreground">
              Agency name
            </label>
            <input
              id="team-name"
              className={inputClass}
              value={name}
              maxLength={NAME_MAX}
              readOnly={!isOwner}
              onChange={(e) => setName(e.target.value)}
            />
            {isOwner && trimmedName.length === 0 && <p className="text-xs text-destructive">Enter an agency name.</p>}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="team-accent" className="text-sm font-medium text-foreground">
                Client portal colour
              </label>
              <HelpTip
                topic="Client portal colour"
                content="Empty means the default colour."
                descriptionId="team-accent-help"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick a colour"
                value={toLongHex(HEX_PATTERN.test(accentValue) ? accentValue : PICKER_START)}
                disabled={!isOwner}
                onChange={(e) => setAccent(e.target.value)}
                className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-background p-1 disabled:cursor-not-allowed disabled:opacity-60"
              />
              <input
                id="team-accent"
                className={`${inputClass} max-w-40 font-mono`}
                value={accent}
                placeholder="Default"
                maxLength={7}
                readOnly={!isOwner}
                spellCheck={false}
                aria-invalid={accentInvalid || undefined}
                aria-describedby={accentInvalid ? "team-accent-help team-accent-error" : "team-accent-help"}
                onChange={(e) => setAccent(e.target.value)}
              />
              {isOwner && accent && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setAccent("")}>
                  Use default
                </Button>
              )}
            </div>
            {accentInvalid && (
              <p id="team-accent-error" className="text-xs text-destructive">
                Use a hex colour like #4f46e5.
              </p>
            )}
          </div>

          {isOwner && (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={!dirty || saving}
                onClick={() => {
                  setName(current.name)
                  setAccent(current.portalAccent ?? "")
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!canSave}>
                {saving && <Spinner className="size-3.5" />}
                Save changes
              </Button>
            </div>
          )}
        </form>
      </Card>

      <input
        ref={logoInputRef}
        type="file"
        accept={UPLOAD_IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(e) => uploadImage("logo", e)}
      />
      <input
        ref={bannerInputRef}
        type="file"
        accept={UPLOAD_IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(e) => uploadImage("banner", e)}
      />

      {isOwner && (
        <Card className="overflow-hidden border-destructive/30 p-0">
          <div className="border-b border-destructive/30 bg-destructive/5 px-5 py-3">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
              <AlertTriangle className="size-4" />
              Danger zone
            </h2>
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-semibold text-foreground">Delete this agency</p>
              <HelpTip
                topic="deleting this agency"
                content="Moves it to trash for 30 days and suspends all of its folders. You can restore it until then."
              />
            </div>
            <Button
              variant="outline"
              className="shrink-0 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
        </Card>
      )}

      <Dialog
        open={deleteOpen}
        onOpenChange={(next) => {
          setDeleteOpen(next)
          if (!next) setConfirmName("")
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {current.name}?</DialogTitle>
            <DialogDescription>
              Every folder in it is suspended. You can restore the agency within 30 days.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="team-delete-confirm" className="text-sm text-foreground">
              Type <span className="font-semibold">{current.name}</span> to confirm.
            </label>
            <input
              id="team-delete-confirm"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleting || confirmName !== current.name}
              onClick={handleDelete}
            >
              {deleting ? "Deleting..." : "Delete agency"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

interface DeletedTeam extends ProfileTrashResponse {
  /** Past its restore deadline — kept in the list by the backend, but restore is refused. */
  expired: boolean
}

function DeletedTeamsCard() {
  const { reload } = useActiveWorkspace()
  const [teams, setTeams] = useState<DeletedTeam[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getTrashedProfiles()
      .then(({ data }) => {
        if (cancelled) return
        const now = Date.now()
        setTeams(data.map((team) => ({ ...team, expired: new Date(team.hardDeleteAfter).getTime() < now })))
      })
      .catch((err) => {
        if (!cancelled) setError(teamErrorMessage(err, "Couldn't load deleted teams."))
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleRestore(team: DeletedTeam) {
    setRestoringId(team.id)
    try {
      await restoreProfile(team.id)
      toast.add({ type: "success", title: `"${team.name}" restored`, description: "Its folders are back too." })
      reload()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't restore the agency",
        description: teamErrorMessage(err, "Please try again."),
      })
      setRestoringId(null)
    }
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
        <h2 className="text-sm font-semibold text-foreground">Deleted agencies</h2>
        <HelpTip
          topic="Deleted agencies"
          content="Agencies you own stay here after deletion and can be restored for 30 days."
        />
      </div>
      {error ? (
        <p className="px-5 py-6 text-sm text-destructive">{error}</p>
      ) : !teams ? (
        <p className="px-5 py-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : teams.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
          <Box className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No deleted agencies.</p>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {teams.map((team) => (
            <div key={team.id} className="flex items-center gap-3 px-5 py-3.5">
              <Avatar className="size-9 rounded-lg">
                <AvatarImage src={team.logoUrl ?? undefined} alt={team.name} className="rounded-lg" />
                <AvatarFallback className="rounded-lg">{getInitials(team.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">{team.name}</p>
                <p className="text-xs text-muted-foreground">
                  Deleted {formatDateLabel(team.deletedAt)} ·{" "}
                  {team.expired ? "can't be restored anymore" : `restore by ${formatDateLabel(team.hardDeleteAfter)}`}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                disabled={team.expired || restoringId !== null}
                onClick={() => handleRestore(team)}
              >
                {restoringId === team.id ? <Spinner className="size-3.5" /> : <RotateCcw className="size-3.5" />}
                Restore
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
