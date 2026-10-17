"use client"

import { useEffect, useState } from "react"
import type { ClientResponse } from "@/lib/api"
import { getAvailableFolderClients, includeFolderClient } from "@/lib/api/folder-clients"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { notifyTasksChanged } from "@/lib/task-events"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

export default function AddExistingClientDialog({ workspaceId, open, onOpenChange, onAdded }: {
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: () => void
}) {
  const [result, setResult] = useState<{ workspaceId: string; clients: ClientResponse[]; error: string | null } | null>(null)
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    getAvailableFolderClients(workspaceId)
      .then(({ data }) => { if (!cancelled) setResult({ workspaceId, clients: data, error: null }) })
      .catch(err => { if (!cancelled) setResult({ workspaceId, clients: [], error: apiErrorMessage(err, "Could not load available projects.") }) })
    return () => { cancelled = true }
  }, [open, workspaceId])
  const current = result?.workspaceId === workspaceId ? result : null
  const rows: { client: ClientResponse; label: string }[] = []
  function visit(clients: ClientResponse[], prefix = "") {
    for (const client of clients) {
      const label = prefix ? `${prefix} / ${client.name}` : client.name
      rows.push({ client, label })
      visit(client.subsidiaries ?? [], label)
    }
  }
  visit(current?.clients ?? [])
  async function add(id: number) {
    setBusy(id)
    setError(null)
    try {
      await includeFolderClient(workspaceId, id)
      notifyTasksChanged()
      onAdded()
      onOpenChange(false)
    } catch (err) { setError(apiErrorMessage(err, "Could not add this project to the folder.")) }
    finally { setBusy(null) }
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>Add existing brand or project</DialogTitle>
        <DialogDescription>Choose a brand or project from this workspace. It will appear in this folder even before it has tasks.</DialogDescription>
      </DialogHeader>
      <input aria-label="Search existing brands and projects" placeholder="Search brands and projects…" value={query} onChange={event => setQuery(event.target.value)} className="rounded-lg border bg-background px-3 py-2 text-sm" />
      {(error || current?.error) && <p role="alert" className="text-sm text-destructive">{error || current?.error}</p>}
      {!current ? <p className="text-sm text-muted-foreground">Loading projects…</p> : <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
        {rows.filter(row => row.label.toLowerCase().includes(query.toLowerCase())).map(({ client, label }) => <div key={client.id} className="flex items-center justify-between gap-3 rounded-lg border p-2">
          <span className="min-w-0 truncate text-sm" title={label}>{label}</span>
          <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void add(client.id)}>{busy === client.id ? "Adding…" : "Add"}</Button>
        </div>)}
        {rows.length === 0 && !current.error && <p className="text-sm text-muted-foreground">No existing brands or projects.</p>}
      </div>}
    </DialogContent>
  </Dialog>
}
