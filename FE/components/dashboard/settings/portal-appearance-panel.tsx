"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Eye, Play, Upload, X } from "lucide-react"

import { ApiError, getProfileSettings, updateProfileSettings, uploadProfileLogo } from "@/lib/api"
import type { PortalAppearance, PortalTheme, ProfileSettingsResponse, UpdateProfileSettingsRequest } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useEntitlements } from "@/lib/hooks/use-entitlements"
import { IMAGE_MAX_BYTES, UPLOAD_IMAGE_TYPES, UPLOAD_IMAGE_TYPES_LABEL, checkImageUpload } from "@/lib/image-upload"
import { accentVariables, appearanceFromSettings, isValidAccent } from "@/lib/portal-appearance"
import { PORTAL_DELIVERABLE_BADGES, PORTAL_STATUS_STYLES } from "@/lib/constants/portal"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import PortalPreviewDialog, { PortalMark } from "@/components/dashboard/project/portal-preview-dialog"

/** The editable part of the look; the logo file waits for Save like every other field. */
interface Draft {
  accent: string
  theme: PortalTheme
  showProjectHeader: boolean
  headerCollapsed: boolean
  showAgencyBranding: boolean
}

function draftOf(s: ProfileSettingsResponse): Draft {
  const a = appearanceFromSettings(s)
  return {
    accent: a.accent ?? "",
    theme: a.theme,
    showProjectHeader: a.showProjectHeader,
    headerCollapsed: a.headerCollapsed,
    showAgencyBranding: a.showAgencyBranding,
  }
}

/** `#abc` → `#aabbcc` — `<input type="color">` only takes the long form. */
function longHex(hex: string) {
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex.toLowerCase()
}

/**
 * Agency settings → Client portal → appearance (VX-D20): logo, accent, the theme a first visit opens in, the home
 * header, and the agency's branding in the top bar — edited as a draft beside a live preview, committed by Save.
 * These belong to the agency (Profile), so only its owner can change them; everyone else sees them read-only.
 */
export default function PortalAppearancePanel({ profileId }: { profileId: string }) {
  const { updateProfile } = useActiveWorkspace()
  const { hasFeature } = useEntitlements(profileId)
  const [settings, setSettings] = useState<ProfileSettingsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [draft, setDraft] = useState<Draft | null>(null)
  // A picked logo waits for Save; `url` is its local preview.
  const [logo, setLogo] = useState<{ file: File; url: string } | null>(null)
  const logoUrlRef = useRef<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const accentId = useId()

  useEffect(() => {
    let cancelled = false
    getProfileSettings(profileId)
      .then(({ data }) => {
        if (cancelled) return
        setSettings(data)
        setDraft(draftOf(data))
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load the portal settings.")
      })
    return () => {
      cancelled = true
    }
  }, [profileId, reloadKey])

  // Free the last local preview when the page goes.
  useEffect(
    () => () => {
      if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current)
    },
    []
  )

  /** Picks (or drops, with null) the logo waiting for Save, freeing the previous preview. */
  function replaceLogo(file: File | null) {
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current)
    const url = file ? URL.createObjectURL(file) : null
    logoUrlRef.current = url
    setLogo(file && url ? { file, url } : null)
  }

  if (!settings || !draft) {
    return loadError ? (
      <FormAlert variant="error">
        {loadError}{" "}
        <button type="button" className="font-medium underline" onClick={() => setReloadKey((k) => k + 1)}>
          Try again
        </button>
      </FormAlert>
    ) : (
      <Skeleton className="h-96 w-full" />
    )
  }

  const canEdit = settings.callerRole === "OWNER"
  const whiteLabel = hasFeature("WHITE_LABEL")
  const saved = draftOf(settings)
  const accentValue = draft.accent.trim()
  const accentInvalid = accentValue !== "" && !isValidAccent(accentValue)
  const dirty = logo !== null || (Object.keys(saved) as (keyof Draft)[]).some((k) => saved[k] !== draft[k])
  const look: PortalAppearance = {
    agencyName: settings.name,
    logoUrl: logo?.url ?? settings.logoUrl,
    accent: accentInvalid ? null : accentValue || null,
    theme: draft.theme,
    showProjectHeader: draft.showProjectHeader,
    headerCollapsed: draft.headerCollapsed,
    showAgencyBranding: draft.showAgencyBranding,
    // VX-R03 — white label comes from the plan, not from a switch here; the preview has to show the same mark the
    // client will actually see.
    hideProductMark: whiteLabel,
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft({ ...draft, [key]: value })

  function pickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const problem = checkImageUpload(file, IMAGE_MAX_BYTES.teamLogo)
    if (problem) {
      setSaveError(problem)
      return
    }
    setSaveError(null)
    replaceLogo(file)
  }

  function cancel() {
    setDraft(saved)
    replaceLogo(null)
    setSaveError(null)
  }

  async function save() {
    if (!settings || !draft || saving || accentInvalid) return
    setSaving(true)
    setSaveError(null)
    try {
      let next = settings
      if (logo) next = (await uploadProfileLogo(profileId, logo.file)).data
      // Only what changed — the backend merges key by key.
      const patch: UpdateProfileSettingsRequest = {}
      if ((accentValue || null) !== (saved.accent || null)) patch.portalAccent = accentValue || null
      if (draft.theme !== saved.theme) patch.portalTheme = draft.theme
      if (draft.showProjectHeader !== saved.showProjectHeader) patch.portalShowProjectHeader = draft.showProjectHeader
      if (draft.headerCollapsed !== saved.headerCollapsed) patch.portalHeaderCollapsed = draft.headerCollapsed
      if (draft.showAgencyBranding !== saved.showAgencyBranding) patch.portalShowAgencyBranding = draft.showAgencyBranding
      if (Object.keys(patch).length > 0) next = (await updateProfileSettings(profileId, patch)).data
      setSettings(next)
      setDraft(draftOf(next))
      replaceLogo(null)
      // The rail and switcher show the agency logo too.
      if (logo) updateProfile(next.id, { name: next.name, logoUrl: next.logoUrl, bannerUrl: next.bannerUrl })
      toast.add({ type: "success", title: "Portal appearance saved", description: "Clients see it the next time they open their portal." })
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Couldn't save the portal appearance. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-1.5">
        <h2 className="font-heading text-lg font-semibold">Client portal appearance</h2>
        <HelpTip
          topic="Client portal appearance"
          content={`How your clients see their portal and every review link you send. One setting for all of ${settings.name} — there's no per-brand override, so nothing has to be configured link by link.`}
        />
      </div>
      {!canEdit && (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Only the agency Owner can change the portal&apos;s appearance.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <fieldset disabled={!canEdit || saving} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium">Brand identity</span>
              <HelpTip topic="Brand identity" content={`Logo: ${UPLOAD_IMAGE_TYPES_LABEL}. Square works best.`} />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
                {look.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={look.logoUrl} alt={`${settings.name} logo`} className="size-full object-cover" />
                ) : (
                  <span className="px-1 text-center font-heading text-sm font-bold">{settings.name}</span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => logoInputRef.current?.click()}>
                  <Upload className="size-3.5" />
                  {settings.logoUrl || logo ? "Replace logo" : "Upload logo"}
                </Button>
                {logo && (
                  <button
                    type="button"
                    onClick={() => replaceLogo(null)}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" /> Keep the current logo
                  </button>
                )}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept={UPLOAD_IMAGE_TYPES.join(",")}
                className="hidden"
                onChange={pickLogo}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor={accentId} className="text-sm font-medium">
                Accent color
              </label>
              <HelpTip
                topic="Accent color"
                content="Buttons and highlights. Leave empty for the default."
                descriptionId={`${accentId}-help`}
              />
            </div>
            <div className="flex items-center gap-2">
              <Input
                id={accentId}
                value={draft.accent}
                onChange={(e) => set("accent", e.target.value)}
                placeholder="Default"
                aria-invalid={accentInvalid || undefined}
                aria-describedby={accentInvalid ? `${accentId}-help ${accentId}-error` : `${accentId}-help`}
                className="font-mono"
              />
              <input
                type="color"
                aria-label="Pick the accent color"
                value={isValidAccent(accentValue) ? longHex(accentValue) : "#90a1b9"}
                onChange={(e) => set("accent", e.target.value)}
                className="size-9 shrink-0 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
              />
            </div>
            {accentInvalid && (
              <p id={`${accentId}-error`} className="text-xs text-destructive">
                Use a hex color like #90a1b9.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium">Default theme</span>
              <HelpTip topic="Default theme" content="What a client sees first. They can still switch." />
            </div>
            <div className="flex gap-2" role="radiogroup" aria-label="Default theme">
              {(["LIGHT", "DARK"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={draft.theme === t}
                  onClick={() => set("theme", t)}
                  className={cn(
                    "h-9 flex-1 rounded-lg border text-sm font-medium transition-colors disabled:opacity-60",
                    draft.theme === t
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted"
                  )}
                >
                  {t === "LIGHT" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </div>

          {/*
            QA S6 (BUG-S6-012): each switch says for itself whether it is editable. The surrounding
            `fieldset disabled` greys the native inputs but does not stop this switch, so a reader could flip it and
            watch the preview change — a block with no Save button pretending to be editable. Nothing was ever sent to
            the server (F5 brought the real value back), but the control lied about what it could do.
          */}
          <SwitchRow
            label="Show project header"
            description="The greeting and “N pieces are ready” line above the work."
            checked={draft.showProjectHeader}
            disabled={!canEdit || saving}
            onChange={(v) => set("showProjectHeader", v)}
          />
          <SwitchRow
            label="Start with header collapsed"
            description="One line instead of the greeting — returning clients go straight to the work."
            checked={draft.headerCollapsed}
            disabled={!canEdit || saving || !draft.showProjectHeader}
            onChange={(v) => set("headerCollapsed", v)}
          />
          <SwitchRow
            label="Show agency branding"
            description={[
              draft.showAgencyBranding
                ? "Your logo and name in the top bar of the portal and of every review link."
                : whiteLabel
                  ? "Off — a neutral mark instead. Your plan removes ours, so clients see no HustlyTasker name."
                  : "Off — clients see the HustlyTasker mark instead of your logo.",
              whiteLabel
                ? "White label is on for your plan: no “Powered by HustlyTasker” anywhere a client looks."
                : "“Powered by HustlyTasker” stays on client pages. Removing it is the White label plan feature.",
            ]}
            checked={draft.showAgencyBranding}
            disabled={!canEdit || saving}
            onChange={(v) => set("showAgencyBranding", v)}
          />
        </fieldset>

        <Card className="flex flex-col gap-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Client preview</h3>
            <span className="text-xs text-muted-foreground">Sample content</span>
          </div>
          <MiniPortal appearance={look} />
          <Button variant="outline" size="sm" className="w-fit gap-1.5" onClick={() => setPreviewOpen(true)}>
            <Eye className="size-3.5" />
            View as client
          </Button>
        </Card>
      </div>

      {saveError && <FormAlert variant="error">{saveError}</FormAlert>}
      {canEdit && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={!dirty || saving} onClick={cancel}>
            Cancel
          </Button>
          <Button disabled={!dirty || saving || accentInvalid} onClick={() => void save()} className="gap-2">
            {saving && <Spinner className="size-4" />}
            Save changes
          </Button>
        </div>
      )}

      {previewOpen && <PortalPreviewDialog open onOpenChange={setPreviewOpen} appearance={look} />}
    </section>
  )
}

function SwitchRow({
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  label: string
  /** What the switch does — shown in the label's help tip, and kept as the switch's accessible description. */
  description: string | string[]
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <HelpTip topic={label} content={description} descriptionId={`${id}-description`} />
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-describedby={`${id}-description`}
      />
    </div>
  )
}

/** A small, scaled-down portal home in the draft's colours and theme — updates as the form changes. */
function MiniPortal({ appearance }: { appearance: PortalAppearance }) {
  return (
    <div
      className={cn(
        appearance.theme === "DARK" ? "dark" : "light",
        "overflow-hidden rounded-lg border border-border bg-background text-foreground"
      )}
      style={accentVariables(appearance.accent) ?? undefined}
    >
      <div className="flex items-center border-b border-border px-3 py-2 text-sm">
        <PortalMark appearance={appearance} />
      </div>
      <div className="flex flex-col gap-3 p-3">
        {appearance.showProjectHeader && (
          <div className="flex flex-col gap-0.5">
            {!appearance.headerCollapsed && <p className="font-heading text-base font-bold">Good morning, Northstar</p>}
            <p className={cn("text-xs", appearance.headerCollapsed ? "font-medium" : "text-muted-foreground")}>
              2 pieces are ready for your review
            </p>
          </div>
        )}
        <div className="flex w-fit gap-0.5 rounded-full border border-border p-0.5 text-xs font-semibold">
          <span className="rounded-full bg-primary px-2 py-0.5 text-primary-foreground">Grid</span>
          <span className="px-2 py-0.5 text-muted-foreground">List</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {["Campaign video 1", "Campaign video 2"].map((title) => (
            <div key={title} className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-1.5">
              <div className="flex aspect-video items-center justify-center rounded bg-muted">
                <Play className="size-3.5 text-muted-foreground" />
              </div>
              <p className="truncate text-xs font-semibold">{title}</p>
              <span
                className={cn(
                  "w-fit rounded px-1.5 py-0.5 text-xs font-semibold",
                  PORTAL_STATUS_STYLES.AWAITING_REVIEW
                )}
              >
                {PORTAL_DELIVERABLE_BADGES.AWAITING_REVIEW}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
