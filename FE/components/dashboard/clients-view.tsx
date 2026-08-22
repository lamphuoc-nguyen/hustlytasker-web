"use client"

import { Fragment, useId, useState } from "react"
import {
  Building2,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { USD_FORMATTER } from "@/lib/format-money"
import {
  initialClients,
  type AvatarColor,
  type Client,
  type ClientStatus,
} from "@/lib/mock/clients"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const avatarStyles: Record<AvatarColor, string> = {
  violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  blue: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  amber: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  rose: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  cyan: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
}

function blockerStyles(pct: number) {
  if (pct === 0) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
  if (pct <= 25) return "bg-amber-500/10 text-amber-600 dark:text-amber-400"
  return "bg-destructive/10 text-destructive"
}

function StatusPill({
  status,
  onChange,
}: {
  status: ClientStatus
  onChange: (status: ClientStatus) => void
}) {
  const isActive = status === "active"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              isActive
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-border bg-muted text-muted-foreground"
            )}
          />
        }
      >
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            isActive ? "bg-emerald-500" : "bg-muted-foreground/50"
          )}
        />
        {isActive ? "Active" : "Paused"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuItem onClick={() => onChange("active")}>
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Active
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onChange("paused")}>
          <span className="size-1.5 rounded-full bg-muted-foreground/50" />
          Paused
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ClientNameCell({
  client,
  onRename,
}: {
  client: Client
  onRename: (name: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(client.name)

  function commit() {
    const trimmed = draft.trim()
    if (trimmed) {
      onRename(trimmed)
      setDraft(trimmed)
    } else {
      setDraft(client.name)
    }
    setEditing(false)
  }

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          avatarStyles[client.avatarColor]
        )}
      >
        {client.name.slice(0, 1).toUpperCase()}
      </span>
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit()
            if (e.key === "Escape") {
              setDraft(client.name)
              setEditing(false)
            }
          }}
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      ) : (
        <>
          <span className="truncate font-medium text-foreground">{client.name}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Rename ${client.name}`}
            className="shrink-0 text-muted-foreground/50 transition-colors hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </button>
        </>
      )}
    </div>
  )
}

function AddClientDialog({ onAdd }: { onAdd: (name: string) => void }) {
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onAdd(trimmed)
    setName("")
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setName("")
      }}
    >
      <DialogTrigger
        render={
          <Button className="gap-1.5">
            <Plus className="size-4" />
            Add Client
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add client</DialogTitle>
          <DialogDescription>
            Create a new client profile to start tracking revenue and tasks.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium text-foreground">
              Client name
            </label>
            <input
              id={inputId}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dawn Foods"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={!name.trim()}>
              <Plus className="size-3.5" />
              Add client
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function ClientsView() {
  const [clients, setClients] = useState<Client[]>(initialClients)
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const filtered = clients.filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase())
  )

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function updateClient(id: string, patch: Partial<Client>) {
    setClients((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }

  function removeClient(id: string) {
    setClients((prev) => prev.filter((c) => c.id !== id))
    setExpanded((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  function addClient(name: string) {
    const colors: AvatarColor[] = ["violet", "blue", "emerald", "amber", "rose", "cyan"]
    const color = colors[clients.length % colors.length]
    setClients((prev) => [
      {
        id: `c${Date.now()}`,
        name,
        avatarColor: color,
        revenue: 0,
        taskTotal: 0,
        blockerPct: 0,
        status: "active",
        subBrands: [],
      },
      ...prev,
    ])
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Building2 className="size-5" />
          </span>
          <div>
            <h1 className="font-heading text-2xl font-semibold text-foreground">
              Client Management
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage Partners, Sub-brands &amp; Performance
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="rounded-full px-2.5 py-1">
            {clients.length} Clients
          </Badge>
          <Button variant="outline" className="gap-1.5 border-emerald-500/25 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-600 dark:text-emerald-400">
            <Wallet className="size-4" />
            Payment Ledger
          </Button>
          <AddClientDialog onAdd={addClient} />
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search clients..."
          className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
                <th className="w-8 px-3 py-3" />
                <th className="w-8 px-1 py-3" />
                <th className="px-2 py-3">Client</th>
                <th className="px-5 py-3">Revenue</th>
                <th className="px-5 py-3">Task</th>
                <th className="px-5 py-3">Blockers</th>
                <th className="px-5 py-3">Status</th>
                <th className="w-20 px-5 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((client, i) => {
                const isExpanded = expanded.has(client.id)
                const hasSubBrands = client.subBrands.length > 0

                return (
                  <Fragment key={client.id}>
                    <tr
                      className={cn(
                        "border-b border-border last:border-0",
                        i % 2 === 1 && "bg-muted/30"
                      )}
                    >
                      <td className="px-3 py-3 text-muted-foreground/40">
                        <GripVertical className="size-4 cursor-grab" />
                      </td>
                      <td className="px-1 py-3">
                        {hasSubBrands && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(client.id)}
                            aria-label={isExpanded ? "Collapse" : "Expand"}
                            className="text-muted-foreground transition-colors hover:text-foreground"
                          >
                            <ChevronRight
                              className={cn(
                                "size-4 transition-transform",
                                isExpanded && "rotate-90"
                              )}
                            />
                          </button>
                        )}
                      </td>
                      <td className="px-2 py-3">
                        <ClientNameCell
                          client={client}
                          onRename={(name) => updateClient(client.id, { name })}
                        />
                      </td>
                      <td className="px-5 py-3">
                        <span className="font-semibold text-foreground">
                          {USD_FORMATTER.format(client.revenue)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-foreground">{client.taskTotal}</td>
                      <td className="px-5 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
                            blockerStyles(client.blockerPct)
                          )}
                        >
                          {client.blockerPct}%
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <StatusPill
                          status={client.status}
                          onChange={(status) => updateClient(client.id, { status })}
                        />
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground"
                            aria-label={`Open ${client.name}`}
                          >
                            <ExternalLink className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`Delete ${client.name}`}
                            onClick={() => removeClient(client.id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded &&
                      client.subBrands.map((brand) => (
                        <tr
                          key={brand.id}
                          className="border-b border-border bg-muted/20 last:border-0"
                        >
                          <td className="px-3 py-2.5" />
                          <td className="px-1 py-2.5" />
                          <td className="px-2 py-2.5">
                            <div className="flex items-center gap-2 pl-4 text-muted-foreground">
                              <span className="size-1 rounded-full bg-muted-foreground/50" />
                              <span className="text-sm text-foreground">{brand.name}</span>
                            </div>
                          </td>
                          <td className="px-5 py-2.5 text-sm text-muted-foreground">
                            {USD_FORMATTER.format(brand.revenue)}
                          </td>
                          <td className="px-5 py-2.5 text-sm text-muted-foreground">
                            {brand.taskTotal}
                          </td>
                          <td className="px-5 py-2.5" />
                          <td className="px-5 py-2.5" />
                          <td className="px-5 py-2.5" />
                        </tr>
                      ))}
                  </Fragment>
                )
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-muted-foreground">
                    {clients.length === 0
                      ? "No clients yet. Add your first client."
                      : "No matching clients found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
