"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type ExpandedState,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { arrayMove } from "@dnd-kit/sortable"
import {
  EllipsisVerticalIcon,
  Eye,
  FolderOpen,
  Library,
  Plus,
  SearchIcon,
  Trash2,
  XIcon,
} from "lucide-react"

import { USD_FORMATTER } from "@/lib/format-money"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import {
  ApiError,
  deleteClient,
  ensureProjectFolder,
  getClients,
  moveClient,
  reorderClients,
  swapClientWithParent,
} from "@/lib/api"
import type { ClientResponse, ClientTier } from "@/lib/api"
import {
  DataGrid,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import {
  DataGridTable,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge } from "@/components/reui/badge"
import { TierBadge } from "@/components/dashboard/client-tier"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterQuery } from "@/components/reui/filters/filters-types"
import { Button } from "@/components/ui/button"
import {
} from "@/components/ui/context-menu"
import {
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useRouter } from "next/navigation"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import ClientDetailSheet from "@/components/dashboard/client-detail-sheet"
import CreateClientDialog from "@/components/dashboard/create-client-dialog"
import {
  CLIENT_DRAG_MIME,
  ClientNameCell,
  DragStateContext,
  DraggableCell,
  TrashDialog,
  clientFilterFields,
  toTableRow,
  type ClientDragPayload,
  type ClientTableRow,
} from "@/components/dashboard/client/clients-table-parts"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"

/** What Delete does to the selected brands — in the selection bar's tip, and still the Delete button's description. */
const BULK_DELETE_HELP_ID = "clients-bulk-delete-help"

export default function ClientsView() {
  const { workspaceId, access } = useActiveWorkspace()
  return <ClientsContent key={`${workspaceId}:${JSON.stringify(access?.permissions)}`} />
}

function ClientsContent() {
  const router = useRouter()
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const openTask = useOpenTask()

  const [clients, setClients] = useState<ClientResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  // The sidebar tree and the project pages read the shared client tree, not this list: after any change here the tree is
  // reloaded too, or a brand made on this page is "Project not found" on its own page until the next full reload.
  const { reload: reloadTree } = useClientTree()
  const reloadClients = useCallback(() => {
    setReloadToken((t) => t + 1)
    reloadTree()
  }, [reloadTree])

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [expanded, setExpanded] = useState<ExpandedState>({})
  const [sorting, setSorting] = useState<SortingState>([])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

  const [createOpen, setCreateOpen] = useState(false)
  const [createParent, setCreateParent] = useState<{ id: number; name: string } | null>(null)
  const [trashOpen, setTrashOpen] = useState(false)
  // Deleting moves a brand and everything under it to Trash: the row menu and the selection bar both ask first.
  const [deleteRequest, setDeleteRequest] = useState<{ ids: number[]; label: string; bulk: boolean } | null>(null)
  const [selectedClient, setSelectedClient] = useState<ClientResponse | null>(null)

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverRootId, setDragOverRootId] = useState<number | null>(null)
  // Root-reorder needs the CURRENT root order at drop time — a ref sidesteps
  // stale-closure issues without forcing `columns` to recompute on every
  // `clients` change (its memo intentionally only depends on `workspaceId`).
  const clientsRef = useRef<ClientResponse[]>(clients)
  useEffect(() => {
    clientsRef.current = clients
  }, [clients])

  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!workspaceId) {
        if (!cancelled && !workspaceLoading) setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const res = await getClients(workspaceId)
        if (cancelled) return
        setClients(res.data)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load brands.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [workspaceId, workspaceLoading, reloadToken])

  const tableRows = useMemo(() => clients.map((c) => toTableRow(c, false)), [clients])

  const selectedTiers = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "tier")
    return (rule?.value as ClientTier[] | undefined) ?? []
  }, [filterQuery])

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tableRows.filter((c) => {
      const matchesSearch = !q || c.name.toLowerCase().includes(q)
      const matchesTier = selectedTiers.length === 0 || selectedTiers.includes(c.tier)
      return matchesSearch && matchesTier
    })
  }, [tableRows, query, selectedTiers])

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  const selectedIds = useMemo(() => Object.keys(rowSelection), [rowSelection])

  function clearSelection() {
    setRowSelection({})
  }

  async function removeClient(clientId: number) {
    if (!workspaceId) return
    try {
      await deleteClient(workspaceId, clientId)
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete brand",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
    setRowSelection((prev) => {
      const next = { ...prev }
      delete next[String(clientId)]
      return next
    })
  }

  async function removeSelected() {
    if (!workspaceId) return
    const targets = selectedIds.map(Number)
    try {
      await Promise.all(targets.map((id) => deleteClient(workspaceId, id)))
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete some brands",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
    clearSelection()
  }

  function openAddSubClient(row: ClientTableRow) {
    setCreateParent({ id: row.clientId, name: row.name })
    setCreateOpen(true)
  }

  // Reads `clientsRef` (not `clients` directly) so it stays correct even
  // though `columns` — where this gets threaded down to `ClientNameCell` —
  // is memoized on `[workspaceId]` only and never recreated when `clients`
  // updates; a plain closure over `clients` would freeze at whatever it was
  // (empty, pre-load) the first time `columns` ran. Same reasoning as
  // `clientsRef`'s other use in `handleRootDrop` above.
  function openClientDetail(clientId: number) {
    for (const root of clientsRef.current) {
      if (root.id === clientId) {
        setSelectedClient(root)
        return
      }
      const sub = root.subsidiaries?.find((s) => s.id === clientId)
      if (sub) {
        setSelectedClient(sub)
        return
      }
    }
    setSelectedClient(null)
  }

  function openAddClient() {
    setCreateParent(null)
    setCreateOpen(true)
  }

  /** Context-menu "make this the client" on a sub-client row — promotes it to a root client. */
  async function promoteToRoot(client: ClientTableRow) {
    if (!workspaceId) return
    try {
      await moveClient(workspaceId, client.clientId, { parentId: null })
      toast.add({ type: "success", title: `"${client.name}" is now its own brand` })
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't promote brand",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }

  function handleDragStart(client: ClientTableRow, e: React.DragEvent<HTMLDivElement>) {
    const payload: ClientDragPayload = client.isSubBrand
      ? { kind: "subclient", clientId: client.clientId, currentParentId: client.parentId }
      : { kind: "root", clientId: client.clientId }
    e.dataTransfer.setData(CLIENT_DRAG_MIME, JSON.stringify(payload))
    e.dataTransfer.effectAllowed = "move"
    setDraggingId(client.id)
  }

  function handleDragEnd() {
    setDraggingId(null)
    setDragOverRootId(null)
  }

  function handleRootDragOver(rootClientId: number, e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes(CLIENT_DRAG_MIME)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    setDragOverRootId(rootClientId)
  }

  function handleRootDragLeave(rootClientId: number) {
    setDragOverRootId((prev) => (prev === rootClientId ? null : prev))
  }

  async function handleRootDrop(targetRootId: number, e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOverRootId(null)
    // Clear here rather than trust the native `dragend` alone: the root-reorder
    // branch below reorders `clients` synchronously, which relocates the
    // dragged row's DOM node in the same tick. Browsers can lose track of an
    // in-flight drag when its source node moves before the drag sequence
    // finishes, so `dragend` can silently never fire — leaving `draggingId`
    // stuck and the row permanently dimmed. A `drop` is a definitive "this
    // drag is over" signal on its own; no need to wait on dragend for it.
    setDraggingId(null)
    if (!workspaceId) return

    let payload: ClientDragPayload
    try {
      payload = JSON.parse(e.dataTransfer.getData(CLIENT_DRAG_MIME))
    } catch {
      return
    }

    if (payload.kind === "root") {
      if (payload.clientId === targetRootId) return
      const ids = clientsRef.current.map((c) => c.id)
      const from = ids.indexOf(payload.clientId)
      const to = ids.indexOf(targetRootId)
      if (from === -1 || to === -1) return
      const nextIds = arrayMove(ids, from, to)

      // Optimistic: the row jumps immediately instead of waiting on the round trip.
      const byId = new Map(clientsRef.current.map((c) => [c.id, c]))
      setClients(nextIds.map((id) => byId.get(id)!))
      try {
        const res = await reorderClients(workspaceId, { orderedIds: nextIds })
        setClients(res.data)
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't reorder brands",
          description: apiErrorMessage(err, "Please try again."),
        })
        reloadClients()
      }
      return
    }

    if (payload.currentParentId === targetRootId) {
      // Dropped a sub-client onto its own current parent — swap them instead
      // of a no-op: the sub-client becomes the root, the old parent becomes
      // its sub-client. Only valid when that parent has no OTHER children
      // (the server rejects it otherwise — their other kids would become
      // grandchildren, deeper than the one level this tree supports).
      try {
        await swapClientWithParent(workspaceId, payload.clientId)
        toast.add({ type: "success", title: "Brands swapped" })
        reloadClients()
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't swap brands",
          description: apiErrorMessage(err, "Please try again."),
        })
      }
      return
    }
    try {
      await moveClient(workspaceId, payload.clientId, { parentId: targetRootId })
      toast.add({ type: "success", title: "Brand moved" })
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't move brand",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }

  /** Shared drag/drop props for every data cell of a row — see `DraggableCell`. */
  function dragPropsFor(client: ClientTableRow) {
    return {
      rowId: client.id,
      clientId: client.clientId,
      isSubBrand: client.isSubBrand,
      onDragStart: (e: React.DragEvent<HTMLDivElement>) => handleDragStart(client, e),
      onDragEnd: handleDragEnd,
      onDragOver: client.isSubBrand
        ? undefined
        : (e: React.DragEvent<HTMLDivElement>) => handleRootDragOver(client.clientId, e),
      onDragLeave: client.isSubBrand ? undefined : () => handleRootDragLeave(client.clientId),
      onDrop: client.isSubBrand
        ? undefined
        : (e: React.DragEvent<HTMLDivElement>) => handleRootDrop(client.clientId, e),
      onCreateSubClient: client.isSubBrand ? undefined : () => openAddSubClient(client),
      onPromoteToRoot: client.isSubBrand ? () => promoteToRoot(client) : undefined,
      onCreateClient: openAddClient,
    }
  }

  /**
   * A brand's shared files. The folder is made on demand — the same call the project page's "Raw files & assets"
   * card makes — so a brand that has never had an upload still opens somewhere rather than nowhere.
   */
  const openRawLibrary = useCallback(
    async (brand: ClientTableRow) => {
      if (!workspaceId) return
      try {
        const { data } = await ensureProjectFolder(workspaceId, brand.clientId, brand.name)
        router.push(`/dashboard/files?folder=${encodeURIComponent(data.id)}&name=${encodeURIComponent(brand.name)}`)
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't open the raw library",
          description: err instanceof ApiError ? err.message : undefined,
        })
      }
    },
    [workspaceId, router]
  )

  const columns = useMemo<ColumnDef<DataGridFeatures, ClientTableRow>[]>(
    () => [
      {
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) =>
          row.original.isSubBrand ? null : <DataGridTableRowSelect row={row} />,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
      },
      {
        accessorKey: "name",
        id: "name",
        header: ({ column }) => <DataGridColumnHeader title="Brand" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => {
          const client = row.original
          return (
            <DraggableCell {...dragPropsFor(client)}>
              <ClientNameCell row={row} client={client} onViewDetails={openClientDetail} />
            </DraggableCell>
          )
        },
        size: 280,
        enableHiding: false,
        meta: { autoSize: true },
      },
      {
        accessorKey: "tier",
        id: "tier",
        header: ({ column }) => <DataGridColumnHeader title="Tier" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <TierBadge tier={row.original.tier} />
          </DraggableCell>
        ),
        size: 120,
      },
      {
        accessorKey: "depositBalance",
        id: "depositBalance",
        header: ({ column }) => <DataGridColumnHeader title="Deposit balance" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="font-semibold text-foreground">
              {row.original.depositBalance == null ? "—" : USD_FORMATTER.format(row.original.depositBalance)}
            </span>
          </DraggableCell>
        ),
        size: 160,
      },
      {
        accessorKey: "revenueUSD",
        id: "revenue",
        header: ({ column }) => (
          <div className="flex items-center gap-1.5">
            <DataGridColumnHeader title="Revenue" column={column} />
            <HelpTip
              topic="Revenue"
              content="Completed tasks in this folder, in USD. A parent brand includes its sub-brands."
            />
          </div>
        ),
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <div className="flex flex-col tabular-nums">
              <span className="font-semibold text-foreground">
                {row.original.revenueUSD == null ? "—" : USD_FORMATTER.format(row.original.revenueUSD)}
              </span>
              {row.original.revenueUSD != null && row.original.openRevenueUSD != null && row.original.openRevenueUSD > 0 && (
                <span className="text-xs text-muted-foreground">
                  +{USD_FORMATTER.format(row.original.openRevenueUSD)} in progress
                </span>
              )}
            </div>
          </DraggableCell>
        ),
        sortingFn: "basic",
        size: 170,
      },
      {
        accessorKey: "paymentRating",
        id: "paymentRating",
        header: ({ column }) => <DataGridColumnHeader title="Payment rating" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="text-foreground">{row.original.paymentRating}/5</span>
          </DraggableCell>
        ),
        size: 140,
      },
      {
        accessorKey: "inputQuality",
        id: "inputQuality",
        header: ({ column }) => <DataGridColumnHeader title="Input quality" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="text-foreground">{row.original.inputQuality}/5</span>
          </DraggableCell>
        ),
        size: 130,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) =>
          row.original.isSubBrand ? null : (
            // Stops a menu click (including a portaled item's — React bubbles
            // portal events through the component tree, not the DOM tree)
            // from also reaching the row's own onClick and popping the
            // details sheet open behind the menu.
            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" size="icon" aria-label={`Actions for ${row.original.name}`} />}
                >
                  <EllipsisVerticalIcon aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {/* VX-CLIENTS-001 — the card's link row, as menu items. "Projects" and "Raw library" are places
                      of their own; the portal, its settings and the brand's people all live in the details sheet,
                      so they are one item rather than four that open the same panel. Brand guidelines belong to a
                      project's resources, which is where the project page keeps them. */}
                  <DropdownMenuItem onClick={() => router.push(`/dashboard/projects/${row.original.clientId}`)}>
                    <FolderOpen aria-hidden="true" />
                    Projects
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void openRawLibrary(row.original)}>
                    <Library aria-hidden="true" />
                    Raw library
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openClientDetail(row.original.clientId)}>
                    <Eye aria-hidden="true" />
                    Portal &amp; settings
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openAddSubClient(row.original)}>
                    <Plus aria-hidden="true" />
                    New project
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleteRequest({ ids: [row.original.clientId], label: `“${row.original.name}”`, bulk: false })}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ),
        enableHiding: false,
        enableResizing: false,
        size: 90,
      },
    ],
    // `draggingId`/`dragOverRootId` are deliberately NOT here — see
    // `DragStateContext`'s javadoc-style comment above for why threading
    // them through here caused a bug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceId, router, openRawLibrary]
  )

  // Memoized so the Provider's value only changes identity when the drag
  // state actually changes, not on every unrelated render of this component.
  const dragContextValue = useMemo(
    () => ({ draggingId, dragOverRootId }),
    [draggingId, dragOverRootId]
  )

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filteredRows,
    pageCount: Math.max(1, Math.ceil(filteredRows.length / pagination.pageSize)),
    getRowId: (row: ClientTableRow) => row.id,
    getSubRows: (row: ClientTableRow) => row.subRows,
    state: { pagination, sorting, rowSelection, expanded },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {/* VX-CLIENTS-001 — the same word the project tree and the breadcrumbs use. A brand holds projects; a
              sub-brand is a project under it. */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <h1 className="font-heading text-2xl font-semibold text-foreground">Brands</h1>
              <HelpTip topic="Brands" content="Agency brands, projects and shared resources." />
            </div>
            <Badge variant="secondary" className="rounded-full px-2.5 py-1">
              {clients.length} {clients.length === 1 ? "brand" : "brands"}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="w-32 gap-1.5 text-red-600 dark:text-red-400"
            onClick={() => setTrashOpen(true)}
          >
            <Trash2 className="size-4" />
            Trash
          </Button>
          <Button className="w-32 gap-1.5" onClick={openAddClient}>
            <Plus className="size-4" />
            New brand
          </Button>
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <DragStateContext.Provider value={dragContextValue}>
        <DataGrid
          table={table}
          recordCount={filteredRows.length}
          isLoading={loading}
          onRowClick={(row) => openClientDetail(row.clientId)}
          emptyMessage={clients.length === 0 ? "No brands yet. Add your first brand." : "No matching brands found."}
          tableLayout={{
            columnsPinnable: false,
            columnsResizable: true,
            columnsMovable: false,
            columnsVisibility: false,
            rowBorder: true,
          }}
        >
          <Frame stacked dense>
            <FrameHeader className="flex flex-row flex-wrap items-center gap-3">
              <InputGroup className="bg-background h-8 w-56">
                <InputGroupAddon align="inline-start">
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Search brands..."
                  value={query}
                  onChange={(e) => updateQuery(e.target.value)}
                />
                {query.length > 0 && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton aria-label="Clear search" title="Clear" onClick={() => updateQuery("")}>
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Filters
                fields={clientFilterFields}
                query={filterQuery}
                onQueryChange={updateFilterQuery}
                showClear
              />
            </FrameHeader>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-foreground">
                    {selectedIds.length} {selectedIds.length === 1 ? "brand" : "brands"} selected
                  </p>
                  <HelpTip
                    label="About deleting brands"
                    content="Move the selected clients to trash. They can be restored within 30 days."
                    descriptionId={BULK_DELETE_HELP_ID}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-describedby={BULK_DELETE_HELP_ID}
                    onClick={() =>
                      setDeleteRequest({
                        ids: selectedIds.map(Number),
                        label: selectedIds.length === 1 ? "this brand" : `${selectedIds.length} brands`,
                        bulk: true,
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={clearSelection}>
                    Clear
                  </Button>
                </div>
              </div>
            )}

            <FramePanel className="border-t border-border p-0">
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </FramePanel>

            <FrameFooter className="border-t border-border py-2">
              <DataGridPagination sizes={[10, 25, 50]} />
            </FrameFooter>
          </Frame>
        </DataGrid>
      </DragStateContext.Provider>

      <CreateClientDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        workspaceId={workspaceId}
        parent={createParent}
        onCreated={reloadClients}
      />
      <Dialog open={deleteRequest !== null} onOpenChange={(open) => !open && setDeleteRequest(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {deleteRequest?.label}?</DialogTitle>
            <DialogDescription>
              It moves to the Brands tab of Trash with everything under it — its projects, their tasks and their files.
              It can be restored from there within 30 days.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteRequest(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const request = deleteRequest
                setDeleteRequest(null)
                if (!request) return
                if (request.bulk) void removeSelected()
                else void removeClient(request.ids[0])
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TrashDialog
        open={trashOpen}
        onOpenChange={setTrashOpen}
        workspaceId={workspaceId}
        onRestored={reloadClients}
      />
      <ClientDetailSheet
        client={selectedClient}
        onOpenChange={(open) => !open && setSelectedClient(null)}
        workspaceId={workspaceId}
        onOpenTask={(taskId) => {
          // The task view opens over the page; the client's sheet would sit on top of it.
          setSelectedClient(null)
          openTask(taskId)
        }}
        onUpdated={(updated) => {
          setSelectedClient(updated)
          reloadClients()
        }}
      />
    </div>
  )
}
