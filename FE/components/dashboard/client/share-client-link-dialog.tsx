"use client"

import { useEffect, useId, useState } from "react"
import { Check, Copy, Inbox, Link2 } from "lucide-react"

import { formatDateLabel } from "@/lib/format-invitation"
import { useCopyToClipboard } from "@/lib/hooks/use-copy-to-clipboard"
import {
  ApiError,
  createClientShareLink,
  getClientShareLinks,
  revokeClientShareLink,
  setClientAcceptsRequests,
  setClientShareLinkPassphrase,
} from "@/lib/api"
import type { ClientResponse, ClientShareLinkResponse } from "@/lib/api"
import ClientWorkflowOverrides from "@/components/dashboard/client-workflow-overrides"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

function withId(ids: ReadonlySet<string>, id: string): Set<string> {
  return new Set(ids).add(id)
}

function withoutId(ids: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(ids)
  next.delete(id)
  return next
}

function shareLinkStatus(link: ClientShareLinkResponse): "Active" | "Revoked" | "Expired" {
  if (link.revokedAt) return "Revoked"
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) return "Expired"
  return "Active"
}

/** Every link minted for the client, newest first, with a two-step revoke for live ones. */
function ShareLinkList({
  links,
  error,
  newLinkId,
  confirmRevokeIds,
  revokingIds,
  onAskRevoke,
  onCancelRevoke,
  onRevoke,
  requirePassword,
}: {
  links: ClientShareLinkResponse[] | null
  error: string | null
  /** VX-R08 — this brand requires a password, so a link without one is shut until someone sets it. */
  requirePassword: boolean
  newLinkId: string | null
  /** Per link: confirming or revoking one never closes another's confirmation. */
  confirmRevokeIds: ReadonlySet<string>
  revokingIds: ReadonlySet<string>
  onAskRevoke: (linkId: string) => void
  onCancelRevoke: (linkId: string) => void
  onRevoke: (linkId: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-muted-foreground">Links</span>
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : links === null ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Loading…
        </div>
      ) : links.length === 0 ? (
        <p className="text-sm text-muted-foreground">No links yet.</p>
      ) : (
        <ul className="flex max-h-56 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {links.map((link) => {
            const status = shareLinkStatus(link)
            const confirming = confirmRevokeIds.has(link.id)
            const revoking = revokingIds.has(link.id)
            return (
              <li key={link.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm text-foreground">
                    Created {formatDateLabel(link.createdAt)}
                    {link.id === newLinkId && <Badge>New</Badge>}
                    <Badge
                      variant={
                        status === "Active" ? "outline" : status === "Revoked" ? "destructive" : "secondary"
                      }
                    >
                      {status}
                    </Badge>
                    {requirePassword && status === "Active" && link.hasPassword === false && (
                      <Badge variant="destructive">Needs a password</Badge>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {link.accessCount > 0
                      ? `Opened ${link.accessCount} ${link.accessCount === 1 ? "time" : "times"}${
                          link.lastAccessedAt ? ` · last ${formatDateLabel(link.lastAccessedAt)}` : ""
                        }`
                      : "Never opened"}
                  </span>
                </div>
                {status === "Active" &&
                  (confirming ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button variant="ghost" size="sm" disabled={revoking} onClick={() => onCancelRevoke(link.id)}>
                        Cancel
                      </Button>
                      <Button variant="destructive" size="sm" disabled={revoking} onClick={() => onRevoke(link.id)}>
                        {revoking && <Spinner className="size-3.5" />}
                        Revoke
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => onAskRevoke(link.id)}>
                      Revoke
                    </Button>
                  ))}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/**
 * Lists every portal link minted for the client and mints new ones on request.
 *
 * A new link's URL is shown exactly once: the backend stores only a hash of the
 * token, so it can't be recovered from the list endpoint or anywhere else. A
 * link that wasn't copied, or that leaked, is revoked here — revoking cuts off
 * every session using it immediately. Links are no longer minted on open: each
 * one stays live until revoked, so opening the dialog just to flip "Receive
 * requests" used to leave another working link behind.
 */
export function ShareClientLinkDialog({
  open,
  onOpenChange,
  client,
  workspaceId,
  onUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  client: ClientResponse
  workspaceId: string
  onUpdated?: (updated: ClientResponse) => void
}) {
  const { isCopied, copyToClipboard } = useCopyToClipboard()
  const requestsSwitchId = useId()
  // Optimistic value while the PATCH is in flight; the switch falls back to the
  // `client` prop once the caller has applied the updated client.
  const [pendingAcceptsRequests, setPendingAcceptsRequests] = useState<boolean | null>(null)
  const [links, setLinks] = useState<ClientShareLinkResponse[] | null>(null)
  const [linksError, setLinksError] = useState<string | null>(null)
  const [confirmRevokeIds, setConfirmRevokeIds] = useState<ReadonlySet<string>>(new Set())
  const [revokingIds, setRevokingIds] = useState<ReadonlySet<string>>(new Set())
  const [linkId, setLinkId] = useState<string | null>(null)
  const [path, setPath] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [passphrase, setPassphrase] = useState("")
  const [savingPassphrase, setSavingPassphrase] = useState(false)
  const [passphraseSet, setPassphraseSet] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false

    async function loadLinks() {
      try {
        const { data } = await getClientShareLinks(workspaceId, client.id)
        if (!cancelled) setLinks(data)
      } catch (err) {
        if (!cancelled) {
          setLinksError(err instanceof ApiError ? err.message : "Couldn't load this client's links.")
        }
      }
    }

    loadLinks()
    return () => {
      cancelled = true
    }
  }, [open, workspaceId, client.id])

  async function handleCreate() {
    setCreating(true)
    setError(null)
    setPassphrase("")
    setPassphraseSet(false)
    try {
      const { data } = await createClientShareLink(workspaceId, client.id)
      setLinkId(data.id)
      setPath(data.url)
      setLinks((prev) => (prev ? [data, ...prev] : prev))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't create a link. Please try again.")
    } finally {
      setCreating(false)
    }
  }

  async function handleRevoke(id: string) {
    setRevokingIds((prev) => withId(prev, id))
    try {
      await revokeClientShareLink(workspaceId, id)
      const revokedAt = new Date().toISOString()
      setLinks((prev) => prev?.map((l) => (l.id === id ? { ...l, revokedAt } : l)) ?? prev)
      if (id === linkId) {
        setLinkId(null)
        setPath(null)
      }
      toast.add({
        type: "success",
        title: "Link revoked",
        description: "Anyone using it lost access right away.",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't revoke the link",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setRevokingIds((prev) => withoutId(prev, id))
      setConfirmRevokeIds((prev) => withoutId(prev, id))
    }
  }

  // Reset between openings so a second link never shows the first one's URL.
  function handleOpenChange(next: boolean) {
    if (!next) {
      setLinks(null)
      setLinksError(null)
      setConfirmRevokeIds(new Set())
      setLinkId(null)
      setPath(null)
      setPassphrase("")
      setPassphraseSet(false)
      setError(null)
    }
    onOpenChange(next)
  }

  const link =
    path && typeof window !== "undefined" ? `${window.location.origin}${path}` : path

  async function handleSetPassphrase() {
    if (!linkId) return
    setSavingPassphrase(true)
    try {
      await setClientShareLinkPassphrase(workspaceId, linkId, { passphrase })
      setPassphraseSet(true)
      toast.add({ type: "success", title: "Password set for this link" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't set the password",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSavingPassphrase(false)
    }
  }

  const acceptsRequests = pendingAcceptsRequests ?? client.acceptsRequests

  async function handleToggleRequests(checked: boolean) {
    setPendingAcceptsRequests(checked)
    try {
      const { data } = await setClientAcceptsRequests(workspaceId, client.id, {
        acceptsRequests: checked,
      })
      // The PATCH response doesn't carry subsidiaries — keep the ones already loaded.
      onUpdated?.({ ...data, subsidiaries: data.subsidiaries ?? client.subsidiaries })
      toast.add({
        type: "success",
        title: checked
          ? `${client.name} can send requests again`
          : `Requests from ${client.name} are turned off`,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't update requests",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setPendingAcceptsRequests(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {/* Opened from inside the client sheet — see `forceBackdrop` for why outside clicks need it. */}
      <DialogContent forceBackdrop className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share client link</DialogTitle>
          <DialogDescription>
            Anyone with an active link can open {client.name}&apos;s portal. Revoking a link cuts off
            access immediately.
          </DialogDescription>
        </DialogHeader>

        {!path ? (
          <div className="flex flex-col gap-2">
            <Button variant="outline" className="gap-1.5 self-start" onClick={handleCreate} disabled={creating}>
              {creating ? <Spinner className="size-3.5" /> : <Link2 className="size-3.5" />}
              {creating ? "Creating link..." : "Create new link"}
            </Button>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="client-share-link-url"
                className="text-xs font-medium text-muted-foreground"
              >
                Portal link
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="client-share-link-url"
                  readOnly
                  value={link ?? ""}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-muted/30 px-3 text-xs text-foreground outline-none"
                />
                <Button
                  size="lg"
                  className="w-24 shrink-0"
                  disabled={!link}
                  onClick={() => link && copyToClipboard(link)}
                >
                  {isCopied ? <Check /> : <Copy />}
                  {isCopied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Copy it now — this link can&apos;t be shown again.
              </p>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <label
                htmlFor="client-share-link-password"
                className="text-xs font-medium text-muted-foreground"
              >
                Optional password
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="client-share-link-password"
                  type="text"
                  value={passphrase}
                  maxLength={72}
                  onChange={(e) => {
                    setPassphrase(e.target.value)
                    setPassphraseSet(false)
                  }}
                  placeholder="Leave empty for no password"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <Button
                  size="lg"
                  className="w-24 shrink-0"
                  disabled={!linkId || savingPassphrase || passphraseSet}
                  onClick={handleSetPassphrase}
                >
                  {savingPassphrase && <Spinner className="size-3.5" />}
                  {passphraseSet ? "Saved" : "Set"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Send the password separately from the link.
              </p>
            </div>
          </div>
        )}

        <Separator className="my-5" />

        <ShareLinkList
          requirePassword={!!client.requireLinkPassword}
          links={links}
          error={linksError}
          newLinkId={linkId}
          confirmRevokeIds={confirmRevokeIds}
          revokingIds={revokingIds}
          onAskRevoke={(id) => setConfirmRevokeIds((prev) => withId(prev, id))}
          onCancelRevoke={(id) => setConfirmRevokeIds((prev) => withoutId(prev, id))}
          onRevoke={handleRevoke}
        />

        <Separator className="my-5" />

        {/* The whole row toggles: the label stretches over it, and the (?) sits above the stretch. */}
        <div className="relative flex items-center justify-between gap-4">
          <span className="flex min-w-0 items-center gap-1.5">
            <label
              htmlFor={requestsSwitchId}
              className="flex cursor-pointer items-center gap-1.5 text-sm font-medium text-foreground after:absolute after:inset-0"
            >
              <Inbox className="size-4 text-muted-foreground" />
              Receive requests
            </label>
            <HelpTip
              topic="Receive requests"
              content={`Let ${client.name} send new task requests from their portal.`}
              descriptionId={`${requestsSwitchId}-help`}
              className="z-10"
            />
          </span>
          <Switch
            id={requestsSwitchId}
            checked={acceptsRequests}
            onCheckedChange={handleToggleRequests}
            disabled={pendingAcceptsRequests !== null}
            aria-describedby={`${requestsSwitchId}-help`}
          />
        </div>

        <Separator className="my-5" />

        {/* VX-R08 — this brand's own rules, beside the links they govern. */}
        <ClientWorkflowOverrides
          workspaceId={workspaceId}
          client={client}
          canEdit
          onClientChange={(next) => onUpdated?.({ ...next, subsidiaries: next.subsidiaries ?? client.subsidiaries })}
        />
      </DialogContent>
    </Dialog>
  )
}
