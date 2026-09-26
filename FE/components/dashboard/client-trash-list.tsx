"use client"

import { useEffect, useState } from "react"
import { Box, RotateCcw, Trash2 } from "lucide-react"

import { getInitials } from "@/lib/utils"
import { formatDateLabel } from "@/lib/format-invitation"
import { ApiError, getTrashedClients, permanentlyDeleteClient, restoreClient } from "@/lib/api"
import type { ClientTrashResponse } from "@/lib/api"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"

/**
 * Soft-deleted clients with Restore / Delete permanently — the body of the Clients page's trash dialog and the
 * Clients tab of the Trash page. Loads on mount; mount it only while it's visible.
 */
export default function ClientTrashList({
  workspaceId,
  onRestored,
}: {
  workspaceId: string
  onRestored: () => void
}) {
  const [items, setItems] = useState<ClientTrashResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    async function run() {
      setLoading(true)
      setError(null)
      try {
        const res = await getTrashedClients(workspaceId)
        if (cancelled) return
        setItems(res.data)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load trash.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  async function handleRestore(item: ClientTrashResponse) {
    setBusyId(item.id)
    try {
      const res = await restoreClient(workspaceId, item.id)
      setItems((prev) => prev.filter((c) => !res.data.restoredIds.includes(c.id)))
      if (res.data.skipped.length > 0) {
        toast.add({
          type: "info",
          title: `"${item.name}" restored`,
          description: `${res.data.skipped.length} sub-brand(s) stayed in trash (name conflict).`,
        })
      } else {
        toast.add({ type: "success", title: `"${item.name}" restored` })
      }
      onRestored()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't restore brand",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusyId(null)
    }
  }

  async function handlePermanentDelete(item: ClientTrashResponse) {
    setBusyId(item.id)
    try {
      await permanentlyDeleteClient(workspaceId, item.id)
      setItems((prev) => prev.filter((c) => c.id !== item.id))
      toast.add({ type: "success", title: `"${item.name}" permanently deleted` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't permanently delete brand",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      {error && <FormAlert variant="error">{error}</FormAlert>}
      <Card className="overflow-hidden p-0">
        {loading ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading trash...</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <Box className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Nothing in trash.</p>
          </div>
        ) : (
          <div className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
            {items.map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                <Avatar className="size-9 rounded-lg">
                  <AvatarFallback className="rounded-lg">{getInitials(item.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Deleted {formatDateLabel(item.deletedAt)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-1.5"
                  disabled={busyId === item.id}
                  onClick={() => handleRestore(item)}
                >
                  <RotateCcw className="size-3.5" />
                  Restore
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={busyId === item.id}
                  onClick={() => handlePermanentDelete(item)}
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  )
}
