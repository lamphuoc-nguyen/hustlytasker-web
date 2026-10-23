"use client"

import { useEffect, useState } from "react"
import { Cloud, Plug, Unplug } from "lucide-react"

import { formatDateLabel } from "@/lib/format-invitation"
import { ApiError, connectIntegration, disconnectIntegration, getIntegrations } from "@/lib/api"
import type { IntegrationProvider, IntegrationResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

export const INTEGRATION_PROVIDERS: { id: IntegrationProvider; name: string; description: string }[] = [
  {
    id: "google",
    name: "Google Drive",
    description: "Lets “Import from folder” on the folder's own page read your private Drive folders.",
  },
  {
    id: "dropbox",
    name: "Dropbox",
    description: "Connects your Dropbox account. Importing tasks from Dropbox folders isn't available yet.",
  },
]

/** Who a connection belongs to — shown in the help tip of the section this panel sits in. */
export const INTEGRATIONS_SCOPE_NOTE =
  "Connections are yours alone — other members connect their own accounts, and they only apply to this folder."

export function integrationName(provider: string): string {
  return INTEGRATION_PROVIDERS.find((p) => p.id === provider)?.name ?? provider
}

// Backend messages are Vietnamese; map the codes these endpoints return.
const INTEGRATION_ERROR_MESSAGES: Record<number, string> = {
  1257: "That link isn't from Google Drive or Dropbox.",
  1258: "Importing from that kind of link isn't available yet. Only Google Drive folders work for now.",
  1259: "The connection took too long. Try connecting again.",
  1260: "Couldn't finish connecting. Try again.",
  1261: "Couldn't find a folder or file in that link. Copy the link again from the sharing menu.",
  1262: "That folder has more than 200 files. Pick a smaller subfolder.",
  1263: "Your connection has expired. Reconnect it in Folder settings → Storage connections.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
}

export function integrationErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  if (err.status === 429) return "Too many attempts. Wait a minute and try again."
  return (err.code !== undefined && INTEGRATION_ERROR_MESSAGES[err.code]) || err.message || fallback
}

/** Your own cloud connections in this workspace. Each member connects their own accounts. */
export default function IntegrationsPanel({ workspaceId }: { workspaceId: string }) {
  const [connections, setConnections] = useState<IntegrationResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmDisconnect, setConfirmDisconnect] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getIntegrations(workspaceId)
      .then((data) => {
        if (cancelled) return
        setConnections(data)
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(integrationErrorMessage(err, "Couldn't load your connections."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, reloadKey])

  async function connect(provider: IntegrationProvider) {
    setBusy(provider)
    try {
      // The provider's consent screen, then back through /auth/oauth2/callback to this tab.
      window.location.assign(await connectIntegration(workspaceId, provider))
    } catch (err) {
      toast.add({
        type: "error",
        title: `Couldn't connect ${integrationName(provider)}`,
        description: integrationErrorMessage(err, "Please try again."),
      })
      setBusy(null)
    }
  }

  async function disconnect(provider: string) {
    setBusy(provider)
    try {
      await disconnectIntegration(workspaceId, provider)
      setConnections((prev) => prev?.filter((c) => c.provider !== provider) ?? prev)
      setConfirmDisconnect(null)
      toast.add({ type: "success", title: `${integrationName(provider)} disconnected` })
    } catch (err) {
      toast.add({
        type: "error",
        title: `Couldn't disconnect ${integrationName(provider)}`,
        description: integrationErrorMessage(err, "Please try again."),
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {loadError ? (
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
      ) : !connections ? (
        <div className="flex justify-center py-10">
          <Spinner className="size-5" />
        </div>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-col divide-y divide-border">
            {INTEGRATION_PROVIDERS.map((provider) => {
              const connection = connections.find((c) => c.provider === provider.id)
              const isBusy = busy === provider.id
              return (
                <div key={provider.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Cloud className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-foreground">{provider.name}</p>
                      <HelpTip topic={provider.name} content={provider.description} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {connection
                        ? `Connected${connection.accountEmail ? ` as ${connection.accountEmail}` : ""} · since ${formatDateLabel(connection.createdAt)}`
                        : "Not connected"}
                    </p>
                  </div>
                  {confirmDisconnect === provider.id ? (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Disconnect?</span>
                      <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => setConfirmDisconnect(null)}>
                        Cancel
                      </Button>
                      <Button size="sm" variant="destructive" disabled={isBusy} onClick={() => void disconnect(provider.id)}>
                        {isBusy && <Spinner className="size-3.5" />}
                        Disconnect
                      </Button>
                    </div>
                  ) : connection ? (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void connect(provider.id)}>
                        Reconnect
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        disabled={busy !== null}
                        onClick={() => setConfirmDisconnect(provider.id)}
                      >
                        <Unplug className="size-3.5" />
                        Disconnect
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      className="gap-1.5"
                      disabled={busy !== null}
                      onClick={() => void connect(provider.id)}
                    >
                      {isBusy ? <Spinner className="size-3.5" /> : <Plug className="size-3.5" />}
                      Connect
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        </Card>
      )}
    </div>
  )
}
