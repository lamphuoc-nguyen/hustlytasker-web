"use client"

import { useEffect, useId, useState } from "react"
import { Send, UserPlus } from "lucide-react"

import { canEdit, canManageWorkspace } from "@/lib/access"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { createClientInvites, getClientContacts, getClientInvites, getFolderResources, revokeClientInvite } from "@/lib/api"
import type { ClientContactResponse, ClientInviteResponse } from "@/lib/api"
import { formatDateLabel } from "@/lib/format-invitation"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import { ChannelBadges } from "@/components/dashboard/client-contacts/channel-badges"
import { ClientContactsSheet } from "@/components/dashboard/client-contacts/client-contacts-sheet"
import { INVITE_BATCH_MAX } from "@/components/dashboard/client-contacts/contact-form"
import {
  INVITE_STATUS_LABELS,
  inviteCandidates,
  invitesSentTitle,
  isLiveInvite,
  mergeInvites,
  taskClientScope,
} from "@/components/dashboard/client-invite/invite-helpers"

const INVITE_DIALOG_HELP = "Each person gets their own link. They don't need to type anything."

const STATUS_VARIANTS: Record<ClientInviteResponse["status"], "outline" | "secondary" | "destructive"> = {
  OPENED: "outline",
  ACTIVE: "secondary",
  REVOKED: "destructive",
  CONTACT_ARCHIVED: "secondary",
}

/**
 * Whether the Share menu offers "Invite client": workspace admins, on a task that sits on a client brand. An internal
 * brand has nobody outside to invite. The client tree may still be loading — then the server has the last word.
 */
function useInviteClientAvailable(clientId: number | null): boolean {
  const { workspaceRole } = useActiveWorkspace()
  const { byId } = useClientTree()
  if (!canManageWorkspace(workspaceRole) || clientId === null) return false
  return !taskClientScope(clientId, byId)?.internal
}

/** The Share menu's "Invite client" row. Renders nothing for editors or internal brands. */
export function InviteClientMenuItem({ clientId, onSelect }: { clientId: number | null; onSelect: () => void }) {
  const helpId = useId()
  const available = useInviteClientAvailable(clientId)
  if (!available) return null
  return (
    // The whole row opens the dialog: the button stretches over it, and the (?) sits above the stretch.
    <div className="relative flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 transition-colors hover:bg-muted">
      <UserPlus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onSelect}
          aria-describedby={helpId}
          className="text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
        >
          Invite client
        </button>
        <HelpTip
          topic="Invite client"
          content="Send people at the client their own review link."
          descriptionId={helpId}
          className="z-10"
        />
      </span>
    </div>
  )
}

/**
 * Share -> Invite client: pick contacts of the task's brand (or its project) and send each one a personal link on
 * their own channels; see who opened theirs, and revoke one. Staff never see the links themselves.
 */
export function InviteClientDialog({
  open,
  onOpenChange,
  taskId,
  clientId,
  projectFolderId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskId: string
  /** The task's client: its brand or one of the brand's projects; null = not on a brand yet. */
  clientId: number | null
  projectFolderId?: string | null
}) {
  const listId = useId()
  const { workspaceId, workspaceRole, access } = useActiveWorkspace()
  const { byId } = useClientTree()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const scope = taskClientScope(clientId, byId)
  const brandName = scope?.brandName ?? "the client"
  const blocked =
    clientId === null
      ? "Add this task to a brand before inviting the client."
      : scope?.internal
        ? "Internal brands have no client to invite."
        : null

  // null = loading.
  const [contacts, setContacts] = useState<ClientContactResponse[] | null>(null)
  const [invites, setInvites] = useState<ClientInviteResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)

  // Fresh lists every time the dialog opens — adjusted during render, the fetch itself is in the effect below.
  const [seenOpen, setSeenOpen] = useState(open)
  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setContacts(null)
      setInvites(null)
      setLoadError(null)
      setSelected(new Set())
      setSendError(null)
      setConfirmRevokeId(null)
    }
  }

  // The sheet takes the screen while it's open; this dialog comes back with whoever was just added.
  const [addingContact, setAddingContact] = useState(false)
  const [contactsRevision, setContactsRevision] = useState(0)
  const canAddContact = clientId !== null && canEdit(access, "CONTACTS", clientId)

  const canLoad = open && isWorkspaceAdmin && !!workspaceId && clientId !== null && !blocked
  useEffect(() => {
    if (!canLoad || !workspaceId || clientId === null) return
    let cancelled = false
    async function load(ws: string, client: number) {
      try {
        const folder = projectFolderId ? (await getFolderResources(ws, projectFolderId)).data : null
        const [contactsRes, invitesRes] = await Promise.all([
          folder?.mode === "INDEPENDENT" ? Promise.resolve({ data: folder.contacts }) : getClientContacts(ws, client), getClientInvites(taskId),
        ])
        if (cancelled) return
        setContacts(contactsRes.data)
        setInvites(invitesRes.data)
      } catch (err) {
        if (!cancelled) setLoadError(apiErrorMessage(err, "Couldn't load the client's contacts."))
      }
    }
    void load(workspaceId, clientId)
    return () => {
      cancelled = true
    }
  }, [canLoad, workspaceId, clientId, taskId, projectFolderId, contactsRevision])

  if (!isWorkspaceAdmin) return null

  const contactList = contacts ?? []
  const inviteList = invites ?? []
  const candidates = inviteCandidates(contactList, inviteList)
  const atLimit = selected.size >= INVITE_BATCH_MAX

  function toggle(contactId: string, next: boolean) {
    setSendError(null)
    setSelected((prev) => {
      const copy = new Set(prev)
      if (next) copy.add(contactId)
      else copy.delete(contactId)
      return copy
    })
  }

  async function handleSend() {
    if (selected.size === 0) return
    setSending(true)
    setSendError(null)
    try {
      const { data } = await createClientInvites(taskId, { contactIds: [...selected] })
      setInvites((prev) => mergeInvites(prev ?? [], data))
      setSelected(new Set())
      toast.add({
        type: "success",
        title: invitesSentTitle(data),
        description: "Each person gets their own link on their channels.",
      })
    } catch (err) {
      setSendError(apiErrorMessage(err, "Couldn't send the invites. Please try again."))
    } finally {
      setSending(false)
    }
  }

  async function handleRevoke(invite: ClientInviteResponse) {
    setRevokingId(invite.id)
    try {
      await revokeClientInvite(taskId, invite.id)
      const revokedAt = new Date().toISOString()
      setInvites(
        (prev) => prev?.map((i) => (i.id === invite.id ? { ...i, status: "REVOKED" as const, revokedAt } : i)) ?? prev
      )
      toast.add({
        type: "success",
        title: "Invite revoked",
        description: `${invite.contactName}'s personal link stopped working.`,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't revoke the invite",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setRevokingId(null)
      setConfirmRevokeId(null)
    }
  }

  const loading = !loadError && (contacts === null || invites === null)

  return (
    <>
    {workspaceId && clientId !== null && scope && (
      <ClientContactsSheet
        open={open && addingContact}
        onOpenChange={(next) => {
          setAddingContact(next)
          if (!next) setContactsRevision((n) => n + 1)
        }}
        workspaceId={workspaceId}
        clientId={clientId}
        folderId={projectFolderId}
        pageName={brandName}
        brandName={brandName}
        projects={(byId.get(scope.brandId)?.children ?? []).map((child) => ({ id: child.id, name: child.name }))}
        defaultProjectId={scope.projectId}
      />
    )}
    <Dialog open={open && !addingContact} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Invite client</DialogTitle>
            <HelpTip topic="Invite client" content={INVITE_DIALOG_HELP} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{INVITE_DIALOG_HELP}</DialogDescription>
        </DialogHeader>

        <div className="-mx-5 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-1">
          {blocked ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{blocked}</p>
          ) : loadError ? (
            <FormAlert variant="error">{loadError}</FormAlert>
          ) : loading ? (
            <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading contacts">
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          ) : (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-xs font-medium text-muted-foreground">People at {brandName}</legend>
                {contactList.length === 0 ? (
                  <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
                    {canAddContact ? (
                      <>
                        No client contacts yet.
                        <Button size="sm" variant="outline" onClick={() => setAddingContact(true)}>
                          Add a contact
                        </Button>
                      </>
                    ) : (
                      "No client contacts yet. Ask someone who can edit this folder's client contacts to add one."
                    )}
                  </div>
                ) : candidates.length === 0 ? (
                  <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
                    Everyone here is already invited.
                  </p>
                ) : (
                  <ul
                    id={listId}
                    className="flex max-h-64 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border"
                  >
                    {candidates.map(({ contact, channels, selectable }) => {
                      const checked = selected.has(contact.id)
                      const disabled = !selectable || (atLimit && !checked) || sending
                      return (
                        <li key={contact.id}>
                          <label
                            className={cn(
                              "flex items-center gap-2.5 px-3 py-2",
                              disabled ? "cursor-not-allowed" : "cursor-pointer hover:bg-muted/40"
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              disabled={disabled}
                              onCheckedChange={(next) => toggle(contact.id, next === true)}
                            />
                            <LetterAvatar label={contact.name} className="size-7 text-xs" />
                            <span className="flex min-w-0 flex-1 flex-col gap-1">
                              <span
                                className={cn(
                                  "truncate text-sm font-medium",
                                  selectable ? "text-foreground" : "text-muted-foreground"
                                )}
                              >
                                {contact.name}
                              </span>
                              {selectable ? (
                                <ChannelBadges channels={channels} />
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  No channel on. Edit the contact to add one.
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {atLimit && (
                  <p className="text-xs text-muted-foreground">You can invite up to {INVITE_BATCH_MAX} people at a time.</p>
                )}
              </fieldset>

              {sendError && <FormAlert variant="error">{sendError}</FormAlert>}

              {candidates.length > 0 && (
                <Button className="gap-1.5 self-end" disabled={selected.size === 0 || sending} onClick={() => void handleSend()}>
                  {sending ? <Spinner className="size-3.5" /> : <Send className="size-3.5" aria-hidden="true" />}
                  {selected.size > 1 ? `Send ${selected.size} invites` : "Send invite"}
                </Button>
              )}

              {inviteList.length > 0 && (
                <>
                  <Separator />
                  <section aria-labelledby={`${listId}-invited`} className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5">
                      <h3 id={`${listId}-invited`} className="text-xs font-medium text-muted-foreground">
                        Invited
                      </h3>
                      <HelpTip
                        label="About revoking an invite"
                        content="Revoking stops their personal link. If they already opened it, they may still have the task's client review link until a new cut replaces it."
                      />
                    </div>
                    <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
                      {inviteList.map((invite) => {
                        const live = isLiveInvite(invite)
                        const confirming = confirmRevokeId === invite.id
                        const revoking = revokingId === invite.id
                        const opened = invite.lastOpenedAt ? ` · opened ${formatDateLabel(invite.lastOpenedAt)}` : ""
                        return (
                          <li key={invite.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-foreground">
                                <span className="min-w-0 truncate font-medium">{invite.contactName}</span>
                                <Badge variant={STATUS_VARIANTS[invite.status]} size="sm">
                                  {INVITE_STATUS_LABELS[invite.status]}
                                </Badge>
                              </span>
                              <span className="text-xs text-muted-foreground">
                                Invited {formatDateLabel(invite.createdAt)}
                                {opened}
                              </span>
                              {live && <ChannelBadges channels={invite.channels} />}
                            </div>
                            {live &&
                              (confirming ? (
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <Button variant="ghost" size="sm" disabled={revoking} onClick={() => setConfirmRevokeId(null)}>
                                    Cancel
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={revoking}
                                    aria-label={`Revoke ${invite.contactName}'s invite`}
                                    onClick={() => void handleRevoke(invite)}
                                  >
                                    {revoking && <Spinner className="size-3.5" />}
                                    Revoke
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="shrink-0"
                                  aria-label={`Revoke ${invite.contactName}'s invite`}
                                  onClick={() => setConfirmRevokeId(invite.id)}
                                >
                                  Revoke
                                </Button>
                              ))}
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
    </>
  )
}
