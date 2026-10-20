"use client"

import { useEffect, useId, useState } from "react"
import { Archive, Pencil, Plus, UsersRound } from "lucide-react"

import { canEdit as canEditResource, canManageWorkspace } from "@/lib/access"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { archiveClientContact, getClientContacts } from "@/lib/api"
import type { ClientContactResponse } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { ChannelBadges } from "@/components/dashboard/client-contacts/channel-badges"
import { ClientContactDialog, type ContactProjectOption } from "@/components/dashboard/client-contacts/client-contact-dialog"
import { liveChannels } from "@/components/dashboard/client-contacts/contact-form"
import { taskClientScope } from "@/components/dashboard/client-invite/invite-helpers"

/** "All projects" / the project's name — only worth saying when the brand has projects. */
function scopeLabel(contact: ClientContactResponse, projects: ContactProjectOption[]): string | null {
  if (contact.projectId === null) return projects.length > 0 ? "All projects" : null
  return projects.find((p) => p.id === contact.projectId)?.name ?? "One project"
}

/**
 * What the directory is for — the tip after the "Client contacts" heading: this section's own when framed, the sheet's
 * header otherwise (client-contacts-sheet.tsx).
 */
export function clientContactsHelp(brandName: string): string[] {
  return [
    `Who at ${brandName} hears about their tasks, and how. Invite them to a task from Share → Invite client.`,
    `Add the people at ${brandName} who review your work — each one gets their own review link.`,
  ]
}

/**
 * "Client contacts" — the brand's directory of people who hear about their tasks, and on which channels. Workspace
 * admins only (it's personal data): an editor gets nothing rendered. Editing also needs the agency's admin role, the
 * same rule as every brand write.
 *
 * `clientId` is the brand, or one of its projects: on a project the list is the people who hear about that project.
 */
export function ClientContactsSection({
  workspaceId,
  clientId,
  folderId,
  brandName,
  projects,
  defaultProjectId = null,
  framed = true,
}: {
  workspaceId: string
  clientId: number
  folderId?: string | null
  brandName: string
  /** The brand's projects, for the "Hears about" choice and the scope badges. */
  projects: ContactProjectOption[]
  /** A new contact's scope (the project page's project); null = the whole brand. */
  defaultProjectId?: number | null
  /** A bordered panel with its own heading (the brand sheet); off inside a sheet that has its own header. */
  framed?: boolean
}) {
  const headingId = useId()
  const archivedSwitchId = useId()
  const { access, workspaceRole } = useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const canEdit = canEditResource(access, "CONTACTS", defaultProjectId ?? clientId)
  // An internal brand (and its projects) is the team's own: nobody outside to message.
  const { byId } = useClientTree()
  const internal = taskClientScope(clientId, byId)?.internal ?? false
  const visibleHere = (isWorkspaceAdmin || canEdit) && !internal

  const [showArchived, setShowArchived] = useState(false)
  // null = loading.
  const [contacts, setContacts] = useState<ClientContactResponse[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The dialogs keep their contact while they close, so the closing frame doesn't flash another title.
  const [editing, setEditing] = useState<{ open: boolean; contact: ClientContactResponse | null }>({
    open: false,
    contact: null,
  })
  const [archiveTarget, setArchiveTarget] = useState<ClientContactResponse | null>(null)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // Back to "loading" the moment the list it shows changes — adjusted during render, not in the effect.
  const listKey = `${workspaceId}:${clientId}:${folderId ?? "project"}:${showArchived}:${reloadKey}`
  const [loadedKey, setLoadedKey] = useState(listKey)
  if (listKey !== loadedKey) {
    setLoadedKey(listKey)
    setContacts(null)
    setError(null)
  }

  useEffect(() => {
    if (!visibleHere) return
    let cancelled = false
    async function load() {
      try {
        const { data } = await getClientContacts(workspaceId, clientId, { includeArchived: showArchived, folderId })
        if (!cancelled) setContacts(data)
      } catch (err) {
        if (!cancelled) setError(apiErrorMessage(err, "Couldn't load the contacts."))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [visibleHere, workspaceId, clientId, folderId, showArchived, reloadKey])

  if (!visibleHere) return null

  // On a project the list holds brand-wide contacts and that project's own; one moved to another project leaves it.
  const listProjectId = defaultProjectId !== null && defaultProjectId === clientId ? clientId : null

  function handleSaved(saved: ClientContactResponse) {
    const fits = listProjectId === null || saved.projectId === null || saved.projectId === listProjectId
    setContacts((prev) => {
      if (!prev) return prev
      const others = prev.filter((c) => c.id !== saved.id)
      const next = fits ? [...others, saved] : others
      return next.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    })
  }

  async function handleArchive(contact: ClientContactResponse) {
    setArchiving(true)
    try {
      await archiveClientContact(workspaceId, clientId, contact.id, folderId)
      const archivedAt = new Date().toISOString()
      setContacts((prev) =>
        prev
          ? showArchived
            ? prev.map((c) => (c.id === contact.id ? { ...c, archivedAt } : c))
            : prev.filter((c) => c.id !== contact.id)
          : prev
      )
      toast.add({
        type: "success",
        title: `${contact.name} archived`,
        description: "Their personal links stopped working.",
      })
      setArchiveOpen(false)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't archive the contact",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setArchiving(false)
    }
  }

  const visible = contacts ?? []
  const addButton = canEdit ? (
    <Button variant="outline" size="sm" className="gap-1" onClick={() => setEditing({ open: true, contact: null })}>
      <Plus aria-hidden="true" />
      Add contact
    </Button>
  ) : null

  const body = (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-2">
          <label htmlFor={archivedSwitchId} className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <Switch id={archivedSwitchId} size="sm" checked={showArchived} onCheckedChange={setShowArchived} />
            Show archived
          </label>
          {!framed && addButton}
        </div>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
          {error}
          <Button variant="ghost" size="xs" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </Button>
        </div>
      ) : contacts === null ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading contacts">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-6 text-center">
          <UsersRound className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">No contacts yet.</p>
          {framed && addButton}
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border" aria-labelledby={framed ? headingId : undefined}>
          {visible.map((contact) => {
            const archived = contact.archivedAt !== null
            const scope = scopeLabel(contact, projects)
            const addresses = [contact.email, contact.phoneE164].filter(Boolean).join(" · ")
            return (
              <li key={contact.id} className={cn("flex items-start gap-2.5 py-2.5", archived && "opacity-70")}>
                <LetterAvatar label={contact.name} className="mt-0.5 size-7 text-xs" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                    <span className="min-w-0 truncate">{contact.name}</span>
                    {scope && (
                      <Badge variant="secondary" size="sm">
                        {scope}
                      </Badge>
                    )}
                    {archived && (
                      <Badge variant="outline" size="sm">
                        Archived
                      </Badge>
                    )}
                  </p>
                  {addresses && <p className="truncate text-xs text-muted-foreground">{addresses}</p>}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ChannelBadges channels={liveChannels(contact)} />
                    {contact.emailUnsubscribed && (
                      <span className="text-xs text-muted-foreground">Unsubscribed from email</span>
                    )}
                  </div>
                  {contact.note && <p className="line-clamp-2 text-xs text-muted-foreground">{contact.note}</p>}
                </div>
                {canEditResource(access, "CONTACTS", contact.projectId ?? contact.clientId) && !archived && (
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit ${contact.name}`}
                      title="Edit"
                      onClick={() => setEditing({ open: true, contact })}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Archive ${contact.name}`}
                      title="Archive"
                      onClick={() => {
                        setArchiveTarget(contact)
                        setArchiveOpen(true)
                      }}
                    >
                      <Archive />
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  return (
    <>
      {framed ? (
        <section
          aria-labelledby={headingId}
          className="flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 id={headingId} className="text-xs font-semibold tracking-wide text-primary-ink uppercase">
                Client contacts
              </h3>
              <HelpTip topic="Client contacts" content={clientContactsHelp(brandName)} />
            </div>
            {visible.length > 0 && addButton}
          </div>
          {body}
        </section>
      ) : (
        body
      )}

      <ClientContactDialog
        open={editing.open}
        onOpenChange={(open) => !open && setEditing((prev) => ({ ...prev, open: false }))}
        workspaceId={workspaceId}
        clientId={clientId}
              folderId={folderId}
        contact={editing.contact}
        projects={projects}
        defaultProjectId={defaultProjectId}
        onSaved={handleSaved}
      />

      <Dialog open={archiveOpen} onOpenChange={(open) => !open && !archiving && setArchiveOpen(false)}>
        <DialogContent forceBackdrop className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Archive {archiveTarget?.name}?</DialogTitle>
            <DialogDescription>
              They lose access to their personal links, and HustlyTasker stops messaging them. Anything they already said on a
              task stays.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={archiving} onClick={() => setArchiveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={archiving}
              onClick={() => archiveTarget && void handleArchive(archiveTarget)}
            >
              {archiving && <Spinner className="size-3.5" />}
              Archive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
