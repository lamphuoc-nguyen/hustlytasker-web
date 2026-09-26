"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"

import type { ClientResponse, ClientTier } from "@/lib/api"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import { USD_FORMATTER } from "@/lib/format-money"
import { cn } from "@/lib/utils"
import { avatarStyle, TierBadge, tierLabels } from "@/components/dashboard/client-tier"
import TaskDetailModal from "@/components/dashboard/task-detail-modal-lazy"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"

// Client-only and loaded on first open — the sheet (billing, payments, recent
// tasks) is far heavier than this card and most board visits never open it.
const ClientDetailSheet = dynamic(() => import("@/components/dashboard/client-detail-sheet"), {
  ssr: false,
})

const TIER_ORDER: ClientTier[] = ["DIAMOND", "GOLD", "SILVER", "standard", "WARNING"]

// Solid fills for the expanded tier bar/legend dots — clients-view.tsx's own
// tierStyles mixes border/bg/text utilities meant for a translucent badge
// background, not a flat swatch, so this mirrors the same hues directly.
const TIER_FILL: Record<ClientTier, string> = {
  DIAMOND: "bg-cyan-500 dark:bg-cyan-400",
  GOLD: "bg-amber-500 dark:bg-amber-400",
  SILVER: "bg-slate-400 dark:bg-slate-300",
  standard: "bg-emerald-500 dark:bg-emerald-400",
  WARNING: "bg-red-500 dark:bg-red-400",
}

// "Comfortable" shows a client list — same COMPACT/WIDGET count convention
// as MembersCard: the first COMPACT_CLIENT_COUNT rows are always visible,
// the rest are rendered but `hidden` until the card's own `@container` box
// is wide enough (@sm), which "expanded" (forcing full row width, see
// board-widgets-panel.tsx) and a wide panel both trigger.
const WIDGET_CLIENT_COUNT = 5
const COMPACT_CLIENT_COUNT = 3

export default function ClientsCard({
  preset = "comfortable",
}: {
  // Optional, defaults to "comfortable" — same convention as every other
  // board widget, in case this card is ever rendered standalone.
  preset?: BoardWidgetSizePreset
}) {
  const { profile, workspaceId, workspaceRole } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)

  // The dashboard already fetched this list once for the whole shell; asking again here made
  // the board request it a second time (and a third, from GuestRequestsCard) on every load.
  const { clients, loading, error, applyUpdate } = useClientTree()
  const [selectedClient, setSelectedClient] = useState<ClientResponse | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  // Latches on first open so the lazy sheet stays mounted and can animate closed.
  const [sheetOpened, setSheetOpened] = useState(false)
  if (selectedClient && !sheetOpened) setSheetOpened(true)

  const isExpanded = preset === "expanded"
  const visibleClients = clients.slice(0, WIDGET_CLIENT_COUNT)

  const totalDeposits = clients.reduce((sum, c) => sum + c.depositBalance, 0)
  const tierCounts = new Map<ClientTier, number>()
  for (const client of clients) {
    tierCounts.set(client.tier, (tierCounts.get(client.tier) ?? 0) + 1)
  }
  const tiersPresent = TIER_ORDER.filter((tier) => (tierCounts.get(tier) ?? 0) > 0)

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard/clients"
          className="text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
        >
          Clients
        </Link>
        {!loading && <Badge variant="secondary">{clients.length}</Badge>}
      </div>

      {error && <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>}

      {!error && !loading && clients.length === 0 && (
        <p className="px-1.5 py-2 text-sm text-muted-foreground">No brands yet.</p>
      )}

      {!error &&
        clients.length > 0 &&
        (isExpanded ? (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {USD_FORMATTER.format(totalDeposits)}
              </p>
              <p className="text-xs text-muted-foreground">Total deposit balance</p>
            </div>

            <div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                {tiersPresent.map((tier) => (
                  <div
                    key={tier}
                    className={TIER_FILL[tier]}
                    style={{ width: `${((tierCounts.get(tier) ?? 0) / clients.length) * 100}%` }}
                    title={`${tierLabels[tier]}: ${tierCounts.get(tier)}`}
                  />
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5">
                {tiersPresent.map((tier) => (
                  <div key={tier} className="flex items-center gap-1.5 text-xs">
                    <span className={cn("size-2 shrink-0 rounded-full", TIER_FILL[tier])} />
                    <span className="text-muted-foreground">{tierLabels[tier]}</span>
                    <span className="font-semibold text-foreground">{tierCounts.get(tier)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {visibleClients.map((client, index) => (
              <button
                key={client.id}
                type="button"
                onClick={() => setSelectedClient(client)}
                className={cn(
                  "items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  index < COMPACT_CLIENT_COUNT ? "flex" : "hidden @sm:flex"
                )}
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                    avatarStyle(client.id)
                  )}
                >
                  {client.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{client.name}</span>
                <span className="shrink-0">
                  <TierBadge tier={client.tier} />
                </span>
              </button>
            ))}
          </div>
        ))}

      {workspaceId && (
        <>
          {sheetOpened && (
            <ClientDetailSheet
              client={selectedClient}
              onOpenChange={(open) => !open && setSelectedClient(null)}
              workspaceId={workspaceId}
              onOpenTask={setSelectedTaskId}
              onUpdated={(updated) => {
                setSelectedClient(updated)
                // The edit came back from the server, so patch the shared tree in place — the
                // sidebar and every other reader see it too, with nothing refetched.
                applyUpdate(updated)
              }}
            />
          )}
          <TaskDetailModal
            taskId={selectedTaskId}
            onOpenChange={(open) => !open && setSelectedTaskId(null)}
            members={members}
            isWorkspaceAdmin={isWorkspaceAdmin}
          />
        </>
      )}
    </Card>
  )
}
