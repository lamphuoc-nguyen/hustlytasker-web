"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Check, Copy, FolderTree, Globe, Lock, RefreshCw, Settings2, UserPlus, X } from "lucide-react"

import {
  ApiError,
  createClientShareLink,
  getClientShareLinks,
  inviteToWorkspace,
  revokeClientShareLink,
  updateClientShareLinkAccess,
} from "@/lib/api"
import type { ClientShareLinkResponse, PortalLinkRole } from "@/lib/api"
import { useCopyToClipboard } from "@/lib/hooks/use-copy-to-clipboard"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import ProjectAccessCheck from "@/components/dashboard/project/project-access-check"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const ROLE_LABELS: Record<PortalLinkRole, string> = {
  VIEWER: "Viewer",
  COMMENTER: "Commenter",
  APPROVER: "Approver",
}
const ROLE_HINTS: Record<PortalLinkRole, string> = {
  VIEWER: "Sees the work, can't comment or decide",
  COMMENTER: "Sees and comments, can't approve",
  APPROVER: "Comments, approves or asks for changes",
}
const ROLES = Object.keys(ROLE_LABELS) as PortalLinkRole[]

/** "KEEP" = leave an existing link's expiry as it is; "NEVER" = no expiry; otherwise days from now. */
type ExpiryChoice = "KEEP" | "7" | "30" | "90" | "NEVER"
const EXPIRY_LABELS: Record<Exclude<ExpiryChoice, "KEEP">, string> = {
  "7": "7 days",
  "30": "30 days",
  "90": "90 days",
  NEVER: "Forever",
}

/** How long a guest's own link works. Remove a guest to cut it off sooner. */
const GUEST_LINK_DAYS = 30

const WORKSPACE_ROLE_LABELS = { OWNER: "Owner", ADMIN: "Supervisor", MEMBER: "Editor" } as const

function isActive(link: ClientShareLinkResponse) {
  return !link.revokedAt && (!link.expiresAt || new Date(link.expiresAt).getTime() > Date.now())
}

function roleOf(link: ClientShareLinkResponse): PortalLinkRole {
  // Links made before roles existed could comment and approve.
  return link.role ?? "APPROVER"
}

function expiryDays(choice: ExpiryChoice): number | null {
  return choice === "NEVER" || choice === "KEEP" ? null : Number(choice)
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })
}

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)

const inputClassName =
  "h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

/**
 * VX-D28 "Share <project>". Three kinds of access, kept apart on purpose:
 * - Project members — the agency's own people (seats). Team access is workspace-wide; Invite adds someone to the
 *   workspace.
 * - Project guests — outside collaborators, each with their own portal link emailed to them (project, role, expiry)
 *   and removed on their own.
 * - General access — one "anyone with the link" portal link, or none (Restricted), with a role and an expiry.
 *
 * A link's address exists only in the response that created it (the server keeps a hash), so Copy is offered right
 * after creating or recreating — never for an older link.
 */
export default function ShareProjectDialog({
  open,
  onOpenChange,
  workspaceId,
  projectId,
  projectName,
  members,
  tasks,
  isBrand,
  campaigns,
  folderName,
  onOpenAdvanced,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  projectId: number
  projectName: string
  members: WorkspaceMemberRow[]
  /** The project's tasks as the page has them — the access check runs against one of these, not an example. */
  tasks: { id: string; title: string }[]
  /** A brand (a root client) — its link covers its campaigns too; a campaign's link covers only itself. */
  isBrand: boolean
  /** The brand's campaigns, named, so "and its campaigns" isn't something the sharer has to take on trust. */
  campaigns: string[]
  /** The subfolder the page is filtered to, if any — what the sharer may think they are sharing. */
  folderName?: string | null
  /** Password and "Receive requests" — the older link dialog. */
  onOpenAdvanced?: () => void
}) {
  const { isCopied, copyToClipboard } = useCopyToClipboard()
  const [links, setLinks] = useState<ClientShareLinkResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Members
  const [memberQuery, setMemberQuery] = useState("")
  // The search box takes the focus as the dialog opens, as it did before the (?) tips came above it.
  const memberSearchRef = useRef<HTMLInputElement>(null)
  const [inviting, setInviting] = useState(false)

  // Guests
  const [guestEmail, setGuestEmail] = useState("")
  const [guestRole, setGuestRole] = useState<PortalLinkRole>("COMMENTER")
  const [addingGuest, setAddingGuest] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  // General access (a draft until "Save access")
  const [mode, setMode] = useState<"RESTRICTED" | "LINK">("RESTRICTED")
  const [role, setRole] = useState<PortalLinkRole>("VIEWER")
  const [expiry, setExpiry] = useState<ExpiryChoice>("30")
  const [saving, setSaving] = useState(false)
  /** The address of a link created in this dialog — the only moment it can be copied. */
  const [freshUrl, setFreshUrl] = useState<string | null>(null)

  const activeLinks = useMemo(() => (links ?? []).filter(isActive), [links])
  const generalLinks = useMemo(() => activeLinks.filter((l) => !l.guestEmail), [activeLinks])
  const guests = useMemo(() => activeLinks.filter((l) => l.guestEmail), [activeLinks])
  const general = generalLinks[0] ?? null

  async function load() {
    try {
      const { data } = await getClientShareLinks(workspaceId, projectId)
      setLinks(data)
      setLoadError(null)
      return data
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Couldn't load this project's links.")
      return null
    }
  }

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getClientShareLinks(workspaceId, projectId)
      .then(({ data }) => {
        if (cancelled) return
        setLinks(data)
        const current = data.filter(isActive).find((l) => !l.guestEmail)
        setMode(current ? "LINK" : "RESTRICTED")
        setRole(current ? roleOf(current) : "VIEWER")
        setExpiry(current ? "KEEP" : "30")
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load this project's links.")
      })
    return () => {
      cancelled = true
    }
  }, [open, workspaceId, projectId])

  function handleOpenChange(next: boolean) {
    if (!next) {
      setLinks(null)
      setLoadError(null)
      setFreshUrl(null)
      setMemberQuery("")
      setGuestEmail("")
    }
    onOpenChange(next)
  }

  const absolute = (path: string) => (typeof window !== "undefined" ? `${window.location.origin}${path}` : path)

  // ---- Members -------------------------------------------------------------------------------------------------

  const needle = memberQuery.trim().toLowerCase()
  const shownMembers = members.filter(
    (m) =>
      !needle ||
      memberDisplayName(m).toLowerCase().includes(needle) ||
      (m.username ?? "").toLowerCase().includes(needle)
  )

  async function inviteMember() {
    const who = memberQuery.trim()
    if (!who) return
    setInviting(true)
    try {
      const { data } = await inviteToWorkspace(workspaceId, { usernameOrEmail: who, role: "MEMBER" })
      toast.add({
        type: "success",
        title: data.directAdd ? `${who} was added to the folder` : `Invitation sent to ${who}`,
        // Invited as MEMBER (an Editor): this adds them to the FOLDER, it grants no project (N113). An Editor's task list is
        // only ever their own (TaskServiceImpl.getTasks), so a task is the way in: a grant would show the name of an empty project.
        description: "This adds them to the folder. Assign them a task here and they'll see this project, with their own tasks in it.",
      })
      setMemberQuery("")
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't invite",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setInviting(false)
    }
  }

  // ---- Guests --------------------------------------------------------------------------------------------------

  async function addGuest() {
    const email = guestEmail.trim()
    if (!looksLikeEmail(email)) return
    setAddingGuest(true)
    try {
      const { data } = await createClientShareLink(workspaceId, projectId, {
        role: guestRole,
        expiresInDays: GUEST_LINK_DAYS,
        guestEmail: email,
      })
      setLinks((prev) => (prev ? [data, ...prev] : [data]))
      setGuestEmail("")
      toast.add({
        type: "success",
        title: `Invitation sent to ${email}`,
        description: `${ROLE_LABELS[guestRole]} on ${projectName}. Their link is their own — remove them to cut it off.`,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't invite the guest",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setAddingGuest(false)
    }
  }

  async function removeGuest(link: ClientShareLinkResponse) {
    setRemovingId(link.id)
    try {
      await revokeClientShareLink(workspaceId, link.id)
      setLinks((prev) => prev?.map((l) => (l.id === link.id ? { ...l, revokedAt: new Date().toISOString() } : l)) ?? prev)
      toast.add({ type: "success", title: `${link.guestEmail} no longer has access` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't remove the guest",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setRemovingId(null)
    }
  }

  // ---- General access ------------------------------------------------------------------------------------------

  async function revokeAll(targets: ClientShareLinkResponse[]) {
    await Promise.all(targets.map((l) => revokeClientShareLink(workspaceId, l.id)))
  }

  async function createGeneral() {
    const { data } = await createClientShareLink(workspaceId, projectId, {
      role,
      expiresInDays: expiryDays(expiry === "KEEP" ? "30" : expiry),
    })
    setFreshUrl(data.url ? absolute(data.url) : null)
    setExpiry("KEEP")
  }

  async function saveAccess() {
    setSaving(true)
    try {
      if (mode === "RESTRICTED") {
        await revokeAll(generalLinks)
        setFreshUrl(null)
        toast.add({ type: "success", title: "Link access turned off", description: "Guests keep their own links." })
      } else if (!general) {
        await createGeneral()
        toast.add({ type: "success", title: "Link created — copy it now" })
      } else {
        await updateClientShareLinkAccess(workspaceId, general.id, {
          role,
          expiresInDays: expiryDays(expiry),
          keepExpiry: expiry === "KEEP",
        })
        setExpiry("KEEP")
        toast.add({ type: "success", title: "Access saved" })
      }
      await load()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't save access",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
      await load()
    } finally {
      setSaving(false)
    }
  }

  /** A fresh address: the old one stops working at once (for anyone it was forwarded to). */
  async function recreate() {
    setSaving(true)
    try {
      await revokeAll(generalLinks)
      await createGeneral()
      await load()
      toast.add({ type: "success", title: "New link created", description: "The old link no longer works." })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't recreate the link",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
      await load()
    } finally {
      setSaving(false)
    }
  }

  const saveHint =
    mode === "RESTRICTED"
      ? generalLinks.length > 0
        ? "Save turns the live link off for everyone holding it. Guests keep their own links."
        : "Save keeps this project on members and guests only."
      : general
        ? "Save changes what the live link allows — its address stays the same, and nothing is emailed."
        : "Save creates the link and shows its address once, here. Nothing is emailed."

  const expiryOptions: ExpiryChoice[] = general && mode === "LINK" ? ["KEEP", "7", "30", "90", "NEVER"] : ["7", "30", "90", "NEVER"]
  const expiryLabel = (c: ExpiryChoice) =>
    c === "KEEP"
      ? general?.expiresAt
        ? `Keep (until ${formatDate(general.expiresAt)})`
        : "Keep (forever)"
      : EXPIRY_LABELS[c]

  // Why the scope line reads as it does — behind the (?) at its end.
  const scopeHelp = [
    ...(isBrand ? ["Campaigns added later are covered too."] : []),
    ...(folderName
      ? [
          `You're in the ${folderName} sub project. Sub projects sort your team's tasks and never appear on a client link, so a sub project can't be shared by itself.`,
        ]
      : []),
  ]

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent initialFocus={memberSearchRef} className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share {projectName}</DialogTitle>
          <DialogDescription>Project access · invitations and link permissions</DialogDescription>
        </DialogHeader>

        {/* VX-R11: everything below is scoped to the PROJECT, whichever subfolder the page was filtered to when
            Share was opened. Say so here rather than let the folder in the tree imply a smaller share. */}
        <div className="flex items-start gap-1.5 rounded-lg bg-muted/50 p-2.5 text-xs text-muted-foreground">
          <FolderTree className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isBrand ? (
              <>
                A link here covers <b className="font-medium text-foreground">{projectName}</b>
                {campaigns.length > 0 ? (
                  <>
                    {" "}
                    and its {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"} ({campaigns.join(", ")})
                  </>
                ) : null}
                .
              </>
            ) : (
              <>
                A link here covers <b className="font-medium text-foreground">{projectName}</b> only — not the rest of
                its brand.
              </>
            )}
            {scopeHelp.length > 0 && (
              <>
                {" "}
                <HelpTip topic="what a link covers" content={scopeHelp} />
              </>
            )}
          </span>
        </div>

        {/* ---- Project members ---- */}
        <section className="flex flex-col gap-2" aria-label="Project members">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold">Project members</h3>
            {/* VX-R10 / UX WP0.5: this once said "team members see every project", which the server has never agreed
                with. API crm/service/impl/EditorClientScope: admins see everything; an editor's navigation is the
                projects their tasks sit in, plus the projects granted to them (navigationClientIds). */}
            <HelpTip
              topic="Project members"
              content="Owners and Supervisors see every project in this folder. Editors see the projects that hold their tasks, plus any project shared with them."
            />
          </div>
          <div className="flex gap-2">
            <input
              ref={memberSearchRef}
              value={memberQuery}
              onChange={(e) => setMemberQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shownMembers.length === 0) void inviteMember()
              }}
              placeholder="Search by name, or type an email to invite"
              className={inputClassName}
            />
            <Button
              className="shrink-0 gap-1.5"
              disabled={inviting || !memberQuery.trim() || shownMembers.length > 0}
              title={shownMembers.length > 0 ? "Already in this folder" : "Invite to the folder"}
              onClick={() => void inviteMember()}
            >
              {inviting ? <Spinner className="size-3.5" /> : <UserPlus className="size-3.5" />}
              Invite
            </Button>
          </div>
          <ul className="flex max-h-40 flex-col overflow-y-auto">
            {shownMembers.map((m) => (
              <li key={m.userId} className="flex items-center gap-2.5 py-1.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold uppercase">
                  {memberDisplayName(m).slice(0, 2)}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{memberDisplayName(m)}</span>
                <span className="rounded-md bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                  {WORKSPACE_ROLE_LABELS[m.role]}
                </span>
              </li>
            ))}
            {shownMembers.length === 0 && (
              <li className="py-1.5 text-xs text-muted-foreground">Nobody on the team matches — Invite adds them.</li>
            )}
          </ul>
        </section>

        <ProjectAccessCheck workspaceId={workspaceId} projectId={projectId} members={members} tasks={tasks} />

        {/* ---- Project guests ---- */}
        <section className="flex flex-col gap-2" aria-label="Project guests">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold">Project guests</h3>
            <HelpTip
              topic="Project guests"
              content={`Each guest gets their own link by email — naming the project, the role and its ${GUEST_LINK_DAYS}-day expiry.`}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void addGuest()
              }}
              placeholder="guest@company.com"
              className={inputClassName}
            />
            <Select value={guestRole} onValueChange={(v) => v && setGuestRole(v as PortalLinkRole)}>
              <SelectTrigger className="h-9 w-32">
                <SelectValue>{ROLE_LABELS[guestRole]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="shrink-0"
              disabled={addingGuest || !looksLikeEmail(guestEmail.trim())}
              onClick={() => void addGuest()}
            >
              {addingGuest && <Spinner className="size-3.5" />}
              Invite guest
            </Button>
          </div>
          {links === null && !loadError ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Spinner className="size-3" /> Loading…
            </p>
          ) : guests.length === 0 ? (
            <p className="text-xs text-muted-foreground">No guests yet</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {guests.map((g) => (
                <li key={g.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{g.guestEmail}</span>
                    <span className="text-xs text-muted-foreground">
                      {ROLE_LABELS[roleOf(g)]} · {g.expiresAt ? `until ${formatDate(g.expiresAt)}` : "no expiry"}
                      {g.accessCount > 0 ? ` · opened ${g.accessCount}×` : " · not opened yet"}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${g.guestEmail}`}
                    disabled={removingId === g.id}
                    onClick={() => void removeGuest(g)}
                  >
                    {removingId === g.id ? <Spinner className="size-3.5" /> : <X className="size-3.5" />}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Separator />

        {/* ---- General access ---- */}
        <section className="flex flex-col gap-2.5" aria-label="General access">
          <h3 className="text-sm font-semibold">General access</h3>
          {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_9rem]">
            <Select value={mode} onValueChange={(v) => v && setMode(v as "RESTRICTED" | "LINK")}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue>
                  <span className="flex items-center gap-1.5">
                    {mode === "RESTRICTED" ? <Lock className="size-3.5" /> : <Globe className="size-3.5" />}
                    {mode === "RESTRICTED" ? "Restricted" : "Anyone with the link"}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RESTRICTED">Restricted — only members and guests</SelectItem>
                <SelectItem value="LINK">Anyone with the link</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={role}
              onValueChange={(v) => v && setRole(v as PortalLinkRole)}
              disabled={mode === "RESTRICTED"}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue>{ROLE_LABELS[role]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    <span className="flex flex-col">
                      <span>{ROLE_LABELS[r]}</span>
                      <span className="text-xs text-muted-foreground">{ROLE_HINTS[r]}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_9rem]">
            <span className="text-sm text-muted-foreground">Link expiry</span>
            <Select
              value={expiry}
              onValueChange={(v) => v && setExpiry(v as ExpiryChoice)}
              disabled={mode === "RESTRICTED"}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue>{expiryLabel(expiry)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {expiryOptions.map((c) => (
                  <SelectItem key={c} value={c}>
                    {expiryLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {freshUrl ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex gap-2">
                <input readOnly value={freshUrl} onFocus={(e) => e.currentTarget.select()} className={inputClassName} />
                <Button className="w-24 shrink-0 gap-1.5" onClick={() => copyToClipboard(freshUrl)}>
                  {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {isCopied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Copy it now — the link can&apos;t be shown again.</p>
            </div>
          ) : (
            general &&
            mode === "LINK" && (
              <p className="text-xs text-muted-foreground">
                A link is live{general.expiresAt ? ` until ${formatDate(general.expiresAt)}` : ""}.{" "}
                <HelpTip
                  topic="the live link"
                  content="Its address is only shown when it's created — recreate it to get one to copy (the old one stops working)."
                />
              </p>
            )
          )}
          {generalLinks.length > 1 && (
            <p className="text-xs text-muted-foreground">
              {generalLinks.length - 1} older link{generalLinks.length === 2 ? " is" : "s are"} still live — Restricted
              or Recreate turns {generalLinks.length === 2 ? "it" : "them"} off too.
            </p>
          )}
        </section>

        {/* VX-R11: say what Save is about to do in this exact state — the settings above are a configuration, and
            nothing in this dialog sends a link anywhere (only inviting a guest emails one). */}
        <p className="text-xs text-muted-foreground">{saveHint}</p>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {onOpenAdvanced && (
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={onOpenAdvanced}>
              <Settings2 className="size-3.5" />
              Password & requests
            </Button>
          )}
          {general && mode === "LINK" && (
            <Button variant="ghost" size="sm" className="gap-1.5" disabled={saving} onClick={() => void recreate()}>
              <RefreshCw className="size-3.5" />
              Recreate link
            </Button>
          )}
          <span className="ml-auto flex gap-2">
            <Button variant="outline" onClick={() => handleOpenChange(false)}>
              Cancel
            </Button>
            <Button disabled={saving || links === null} onClick={() => void saveAccess()}>
              {saving && <Spinner className="size-3.5" />}
              Save access
            </Button>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
