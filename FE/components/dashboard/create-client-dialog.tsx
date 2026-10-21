"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Building2, ChevronDown, FolderClosed, Users } from "lucide-react"

import { ApiError, createClient, createClientShareLink, setClientBrief, uploadClientLogo } from "@/lib/api"
import type { BrandKind, ClientResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Label } from "@/components/ui/label"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import { LetterAvatar, SearchPicker } from "@/components/dashboard/create-task/search-picker"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { toast } from "@/components/ui/toast"
import { DateField } from "@/components/ui/date-field"

/** The image the server accepts for a brand (see the API): 5 MB, common photo formats. */
const LOGO_MAX_BYTES = 5 * 1024 * 1024
const LOGO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/avif"

/** `description` is what the option means — the tip after its title, and still the radio's accessible description. */
const KIND_OPTIONS: { kind: BrandKind; title: string; description: string; icon: typeof Users }[] = [
  {
    kind: "CLIENT",
    title: "Client",
    description: "Your client can review and approve work you share with them.",
    icon: Users,
  },
  {
    kind: "INTERNAL",
    title: "Internal Brand",
    description: "For your team only. No external review needed.",
    icon: Building2,
  },
]

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "?"
  )
}

/** Create-client form, controlled from the parent so it can be opened either
 * from the header button (root client) or a row's "Add sub-client" action —
 * a `DialogTrigger` nested inside a `DropdownMenuItem` closes/unmounts along
 * with the menu before the dialog can open.
 *
 * A root client is a brand (VX-E01): name, whose it is (a client's, or the agency's own), and an optional image —
 * held in the browser until the brand exists, then uploaded. A sub-client (campaign) is just a name. */
export default function CreateClientDialog({
  open,
  onOpenChange,
  workspaceId,
  parent,
  brandOptions,
  brandFolder = null,
  onCreated,
  initialName = "",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  parent: { id: number; name: string } | null
  /**
   * VX-NAV-ADD-001 — creating a PROJECT from the tree's + , where no brand is chosen yet: the brands to pick from.
   * Given, the dialog makes a project under the picked brand instead of a brand.
   */
  brandOptions?: { id: number; name: string }[]
  /**
   * Video review R1 (V07) — "New brand" from a brand folder's menu: the brand is created IN this folder (one request, so
   * it never lands at the root first). Null/absent = the global button: no folder. Only a brand takes it.
   */
  brandFolder?: { id: string; name: string } | null
  onCreated: (client: ClientResponse) => void
  /** Pre-fills the name — the Global View's first-brand card passes what was typed there. */
  initialName?: string
}) {
  const inputId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initialName)
  const [kind, setKind] = useState<BrandKind>("CLIENT")
  const [logo, setLogo] = useState<{ file: File; preview: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const picking = brandOptions !== undefined
  const isBrand = parent == null && !picking
  // VX-NAV-BRAND-APPROVER-001 — step 2, and only for a client brand: an internal one has nobody outside to invite.
  // A project from the tree's + starts one step earlier: "Select Brand for Project".
  const firstStep = picking ? "brand" : "details"
  const [step, setStep] = useState<"brand" | "details" | "approver">(firstStep)
  const [approverEmail, setApproverEmail] = useState("")
  const [pickedBrandId, setPickedBrandId] = useState<number | null>(null)
  // VX-NAV-PROJECT-CREATE-001 — a project's own period is opt-in; off, its tasks' deadlines describe it.
  const [timelineOn, setTimelineOn] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [brief, setBrief] = useState("")
  const needsApprover = isBrand && kind === "CLIENT"
  const brandName = picking ? brandOptions?.find((b) => b.id === pickedBrandId)?.name ?? null : parent?.name ?? null

  // The preview is an object URL — released when replaced or when the dialog lets go of it.
  useEffect(() => () => {
    if (logo) URL.revokeObjectURL(logo.preview)
  }, [logo])

  function reset() {
    setName(initialName)
    setKind("CLIENT")
    setLogo(null)
    setError(null)
    setStep(firstStep)
    setApproverEmail("")
    setPickedBrandId(null)
    setTimelineOn(false)
    setAdvancedOpen(false)
    setStartDate("")
    setEndDate("")
    setBrief("")
  }

  function pickLogo(file: File | undefined) {
    if (!file) return
    if (file.size > LOGO_MAX_BYTES) {
      setError("That image is over 5 MB — pick a smaller one.")
      return
    }
    setError(null)
    setLogo({ file, preview: URL.createObjectURL(file) })
  }

  /**
   * Nothing is written until the last step: step 1 only collects, so "Back" out of the approver step leaves no
   * half-made brand behind. The invitation is sent after the brand exists, and its failure is reported without
   * pretending the brand wasn't created.
   */
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (step === "brand") {
      if (pickedBrandId !== null) setStep("details")
      return
    }
    if (needsApprover && step === "details") {
      if (!name.trim()) return
      if (!error) setStep("approver")
      return
    }
    void create(step === "approver" ? approverEmail.trim() || null : null)
  }

  async function create(inviteEmail: string | null) {
    const trimmed = name.trim()
    if (!trimmed) return
    if (picking && pickedBrandId === null) {
      setError("Pick the brand this project belongs to.")
      return
    }
    // The server refuses a half-period and a backwards one (1411); saying so here saves the round trip.
    if (timelineOn && (!startDate || !endDate)) {
      setError("Give both dates, or switch the timeline off to use the task deadlines.")
      return
    }
    if (timelineOn && endDate < startDate) {
      setError("The end date can't be before the start date.")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await createClient(workspaceId, {
        name: trimmed,
        parentId: picking ? pickedBrandId ?? undefined : parent?.id,
        brandKind: isBrand ? kind : undefined,
        ...(isBrand && brandFolder ? { brandFolderId: brandFolder.id } : {}),
        ...(timelineOn && startDate && endDate ? { startDate, endDate } : {}),
      })
      let created = res.data
      if (isBrand && logo) {
        try {
          created = (await uploadClientLogo(workspaceId, created.id, logo.file)).data
        } catch (err) {
          // The brand exists either way — say so rather than failing the whole step.
          toast.add({
            type: "error",
            title: `${trimmed} was created, but its image didn't upload`,
            description: err instanceof ApiError ? err.message : "Add it later from the brand.",
          })
        }
      }
      const briefHtml = brief.trim() ? sanitizeNotesHtml(brief) : ""
      if (briefHtml) {
        try {
          // The brief is its own column with its own endpoint — written straight after the project exists.
          await setClientBrief(workspaceId, created.id, briefHtml, 0)
        } catch (err) {
          toast.add({
            type: "error",
            title: `${trimmed} was created, but its brief wasn't saved`,
            description: err instanceof ApiError ? err.message : "Write it again from the project's brief card.",
          })
        }
      }
      if (inviteEmail) {
        try {
          // The link the approver gets: their own, never expiring, and the server emails it to them.
          await createClientShareLink(workspaceId, created.id, {
            role: "APPROVER",
            expiresInDays: null,
            guestEmail: inviteEmail,
          })
          toast.add({ type: "success", title: `Invitation sent to ${inviteEmail}` })
        } catch (err) {
          toast.add({
            type: "error",
            title: `${trimmed} was created, but the invitation wasn't sent`,
            description: err instanceof ApiError ? err.message : "Invite them from the brand's portal links.",
          })
        }
      }
      reset()
      onOpenChange(false)
      onCreated(created)
    } catch (err) {
      // A listed code reads in English (e.g. 1412: the brand folder it was made from is gone); anything else as before.
      setError(
        apiErrorMessage(
          err,
          err instanceof ApiError ? err.message : isBrand ? "Failed to create brand." : "Failed to create project."
        )
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) reset()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {step === "approver"
              ? "Invite brand approver"
              : step === "brand"
                ? "Select Brand for Project"
                : isBrand
                  ? "Create a new Brand"
                  : "Create Project"}
          </DialogTitle>
          <DialogDescription className={cn(step === "details" && "sr-only")}>
            {step === "approver"
              ? `${name.trim()} · Add the main contact who will review and approve work.`
              : step === "brand"
                ? "Choose the brand under which to create the new project."
                : isBrand
                  ? "A brand holds its projects, campaigns and tasks."
                  : "A project lives inside a brand and holds its tasks."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            // Ctrl/⌘ + Enter creates from anywhere in the form, the brief editor included.
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              e.currentTarget.requestSubmit()
            }
          }}
          className="flex flex-col gap-4"
        >
          {step === "brand" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">
                  Brand <span className="text-destructive">*</span>
                </span>
                <SearchPicker
                  items={(brandOptions ?? []).map((b) => ({ id: b.id, label: b.name }))}
                  value={pickedBrandId}
                  onChange={setPickedBrandId}
                  placeholder="Pick brand"
                  searchPlaceholder="Search brands..."
                  emptyText="No brands yet — create one first."
                  avatar
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pickedBrandId === null}>
                  Continue
                </Button>
              </DialogFooter>
            </>
          ) : step === "approver" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${inputId}-approver`}>Email *</Label>
                <input
                  id={`${inputId}-approver`}
                  autoFocus
                  type="email"
                  value={approverEmail}
                  onChange={(e) => setApproverEmail(e.target.value)}
                  placeholder="approver@example.com"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                {/* Said plainly because it leaves the building: this really sends a message. */}
                <p className="text-xs text-muted-foreground">
                  They get their own approver link by email — it never expires, and you can revoke or change it from
                  the brand&apos;s portal links.
                </p>
              </div>
              {error && <FormAlert variant="error">{error}</FormAlert>}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    setStep("details")
                    setError(null)
                  }}
                >
                  Back
                </Button>
                <Button type="button" variant="ghost" disabled={submitting} onClick={() => void create(null)}>
                  Skip for now
                </Button>
                <Button type="submit" disabled={submitting || !approverEmail.trim()}>
                  {submitting ? "Creating..." : "Continue"}
                </Button>
              </DialogFooter>
            </>
          ) : (
          <>
          {!isBrand && brandName && (
            <span className="flex w-fit items-center gap-2 rounded-full border border-border bg-muted/40 py-1 pr-3 pl-1 text-xs">
              <LetterAvatar label={brandName} />
              <span className="font-medium">{brandName}</span>
              <span className="text-muted-foreground">· Brand</span>
            </span>
          )}
          {isBrand && brandFolder && (
            <span
              data-testid="create-brand-folder"
              className="flex w-fit items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs"
            >
              <FolderClosed className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>
                In folder <span className="font-medium">{brandFolder.name}</span>
              </span>
            </span>
          )}
          {isBrand && (
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={logo ? "Change image" : "Add image"}
                className="flex size-16 items-center justify-center overflow-hidden rounded-full bg-secondary text-sm font-semibold text-secondary-foreground ring-offset-2 transition hover:ring-2 hover:ring-ring"
              >
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local object URL preview
                  <img src={logo.preview} alt="" className="size-full object-cover" />
                ) : (
                  initials(name)
                )}
              </button>
              <button
                type="button"
                onClick={() => (logo ? setLogo(null) : fileRef.current?.click())}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                {logo ? "Remove image" : "Add Image"}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept={LOGO_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  pickLogo(e.target.files?.[0])
                  e.target.value = ""
                }}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>{isBrand ? "Brand Name *" : "Project Name *"}</Label>
            <input
              id={inputId}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isBrand ? "e.g. Northstar Studio" : "Enter project name"}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
            />
          </div>

          {isBrand && (
            <div role="radiogroup" aria-label="Brand type" className="flex flex-col gap-2">
              {KIND_OPTIONS.map((o) => {
                const selected = kind === o.kind
                const helpId = `${inputId}-kind-${o.kind}-help`
                return (
                  // The whole card picks the option: the radio button stretches over it, and the (?) sits above it.
                  <div
                    key={o.kind}
                    className={cn(
                      "relative flex items-center gap-3 rounded-lg border p-3 transition-colors",
                      selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted"
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded border",
                        selected ? "border-primary bg-primary text-primary-foreground" : "border-border"
                      )}
                    >
                      {selected && <span className="size-1.5 rounded-sm bg-current" />}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-describedby={helpId}
                        onClick={() => setKind(o.kind)}
                        className="text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                      >
                        {o.title}
                      </button>
                      <HelpTip topic={o.title} content={o.description} descriptionId={helpId} className="z-10" />
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {/* VX-NAV-PROJECT-CREATE-001 / VX-NAV-TIMELINE-001 — a brand has no period of its own (its campaigns
              do), so this belongs to a project. Off by default and it says what "off" means. */}
          {!isBrand && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label>
                  Brief <span className="font-normal text-muted-foreground">(Optional)</span>
                </Label>
                <NotesEditor value={brief} onChange={setBrief} />
              </div>

              <div className="rounded-lg border border-border">
                <button
                  type="button"
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen((open) => !open)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
                >
                  <span className="font-medium">Advanced settings</span>
                  <span className="text-muted-foreground">· Timeline</span>
                  <ChevronDown
                    className={cn("ml-auto size-4 text-muted-foreground transition-transform", advancedOpen && "rotate-180")}
                    aria-hidden="true"
                  />
                </button>
                {advancedOpen && (
                  <div className="flex flex-col gap-3 border-t border-border px-3 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-medium">Timeline</span>
                        <span className="text-xs text-muted-foreground">
                          {timelineOn
                            ? "Choose a start date and end date."
                            : "Dates will be calculated automatically from task deadlines."}
                        </span>
                      </div>
                      <span className="shrink-0">
                      <SegmentedToggle
                        value={timelineOn ? "set" : "auto"}
                        onChange={(next) => {
                          setTimelineOn(next === "set")
                          setError(null)
                        }}
                        options={[
                          { value: "auto", label: "Auto" },
                          { value: "set", label: "Set dates" },
                        ]}
                      />
                      </span>
                    </div>

              {timelineOn && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${inputId}-start`}>Start date</Label>
                    <DateField
                      id={`${inputId}-start`}
                      value={startDate}
                      onChange={(next) => {
                        setStartDate(next)
                        setError(null)
                      }}
                      clearable
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${inputId}-end`}>End date</Label>
                    <DateField
                      id={`${inputId}-end`}
                      value={endDate}
                      min={startDate || undefined}
                      onChange={(next) => {
                        setEndDate(next)
                        setError(null)
                      }}
                      clearable
                    />
                  </div>
                </div>
              )}
                  </div>
                )}
              </div>
            </>
          )}

          {error && <FormAlert variant="error">{error}</FormAlert>}
          <DialogFooter>
            {picking && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto"
                disabled={submitting}
                onClick={() => {
                  setStep("brand")
                  setError(null)
                }}
              >
                Back
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            {/* "Next" only when there IS a next step — an internal brand and a project are created by this button. */}
            <Button type="submit" className="gap-2" disabled={!name.trim() || submitting}>
              {submitting ? "Creating..." : needsApprover ? "Next" : "Create"}
              {!submitting && !needsApprover && (
                <kbd className="rounded bg-primary-foreground/15 px-1 font-sans text-[11px]">Ctrl ↵</kbd>
              )}
            </Button>
          </DialogFooter>
          </>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
