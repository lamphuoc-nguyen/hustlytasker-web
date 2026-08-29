"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Archive,
  ArrowRight,
  Check,
  Clock,
  CloudUpload,
  Copy,
  File as FileIcon,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  List,
  ListFilter,
  Music2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format-bytes"
import { formatDateLabel } from "@/lib/format-invitation"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import {
  demoAssets,
  demoCollections,
  kindFromMimeType,
  type FileAsset,
  type FileCollection,
  type FileKind,
  type ShareLink,
} from "@/lib/mock/files"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type Section = "assets" | "recently-deleted" | "share-links" | { collectionId: string }

const kindIcon: Record<FileKind, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  image: ImageIcon,
  video: Film,
  audio: Music2,
  document: FileText,
  archive: Archive,
  other: FileIcon,
}

function isCollectionSection(section: Section): section is { collectionId: string } {
  return typeof section === "object"
}

function NavItem({
  icon: Icon,
  label,
  count,
  active,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  count?: number
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-medium transition-colors",
        active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {typeof count === "number" && (
        <span className="text-xs text-muted-foreground">{count}</span>
      )}
    </button>
  )
}

export default function FilesView() {
  const router = useRouter()
  const { user } = useCurrentUser()
  const [assets, setAssets] = useState<FileAsset[]>([])
  const [collections, setCollections] = useState<FileCollection[]>([])
  const [shareLinks, setShareLinks] = useState<ShareLink[]>([])

  const [section, setSection] = useState<Section>("assets")
  const [query, setQuery] = useState("")
  const [collectionsExpanded, setCollectionsExpanded] = useState(true)
  const [creatingCollection, setCreatingCollection] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState("")
  const [dragDepth, setDragDepth] = useState(0)
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const liveAssets = useMemo(() => assets.filter((a) => !a.deletedAt), [assets])
  const deletedAssets = useMemo(() => assets.filter((a) => a.deletedAt), [assets])

  const visibleAssets = useMemo(() => {
    const scoped = isCollectionSection(section)
      ? liveAssets.filter((a) => a.collectionId === section.collectionId)
      : liveAssets
    const q = query.trim().toLowerCase()
    if (!q) return scoped
    return scoped.filter((a) => a.name.toLowerCase().includes(q))
  }, [liveAssets, section, query])

  const isEmptyWorkspace = assets.length === 0 && collections.length === 0

  function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    const collectionId = isCollectionSection(section) ? section.collectionId : null
    const newAssets: FileAsset[] = Array.from(fileList).map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      sizeBytes: file.size,
      kind: kindFromMimeType(file.type),
      collectionId,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      uploadedBy: user?.displayName || user?.username || "You",
      createdAt: new Date().toISOString(),
      deletedAt: null,
    }))
    setAssets((prev) => [...newAssets, ...prev])
    if (isCollectionSection(section)) return
    setSection("assets")
  }

  function seedDemo() {
    setCollections(demoCollections)
    setAssets(demoAssets)
  }

  function softDelete(id: string) {
    setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, deletedAt: new Date().toISOString() } : a)))
  }

  function restore(id: string) {
    setAssets((prev) => prev.map((a) => (a.id === id ? { ...a, deletedAt: null } : a)))
  }

  function permanentlyDelete(id: string) {
    setAssets((prev) => {
      const target = prev.find((a) => a.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((a) => a.id !== id)
    })
    setShareLinks((prev) => prev.filter((link) => link.fileId !== id))
  }

  function assignToCollection(fileId: string, collectionId: string | null) {
    setAssets((prev) => prev.map((a) => (a.id === fileId ? { ...a, collectionId } : a)))
  }

  function createCollection() {
    const name = newCollectionName.trim()
    if (!name) {
      setCreatingCollection(false)
      return
    }
    const collection: FileCollection = { id: `col-${Date.now()}`, name }
    setCollections((prev) => [...prev, collection])
    setNewCollectionName("")
    setCreatingCollection(false)
    setSection({ collectionId: collection.id })
  }

  function createShareLink(file: FileAsset) {
    setShareLinks((prev) => [
      {
        id: `link-${Date.now()}`,
        fileId: file.id,
        fileName: file.name,
        url: `https://hustlytasker.app/s/${Math.random().toString(36).slice(2, 10)}`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ])
  }

  async function copyShareLink(link: ShareLink) {
    try {
      await navigator.clipboard.writeText(link.url)
      setCopiedLinkId(link.id)
      setTimeout(() => setCopiedLinkId((current) => (current === link.id ? null : current)), 1500)
    } catch {
      // Clipboard permission denied — nothing to recover from here.
    }
  }

  function revokeShareLink(id: string) {
    setShareLinks((prev) => prev.filter((link) => link.id !== id))
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragDepth(0)
    if (section === "recently-deleted" || section === "share-links") return
    addFiles(e.dataTransfer.files)
  }

  const sectionTitle = isCollectionSection(section)
    ? collections.find((c) => c.id === section.collectionId)?.name ?? "Collection"
    : section === "assets"
      ? "Assets"
      : section === "recently-deleted"
        ? "Recently Deleted"
        : "Share Links"

  const canUploadHere = section !== "recently-deleted" && section !== "share-links"

  return (
    <div className="flex h-[calc(100dvh-8rem)] min-h-[520px] gap-5">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files)
          e.target.value = ""
        }}
      />

      {/* Left rail */}
      <div className="flex w-56 shrink-0 flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-0.5">
          <NavItem
            icon={FolderOpen}
            label="Assets"
            count={liveAssets.length}
            active={section === "assets"}
            onClick={() => setSection("assets")}
          />

          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setCollectionsExpanded((v) => !v)}
              className="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Folder className="size-4 shrink-0" />
              <span className="flex-1">Collections</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCollectionsExpanded(true)
                setCreatingCollection(true)
              }}
              aria-label="New collection"
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-3.5" />
            </button>
          </div>

          {collectionsExpanded && (
            <div className="ml-4 flex flex-col gap-0.5 border-l border-border pl-2.5">
              {collections.map((collection) => (
                <NavItem
                  key={collection.id}
                  icon={Folder}
                  label={collection.name}
                  count={liveAssets.filter((a) => a.collectionId === collection.id).length}
                  active={isCollectionSection(section) && section.collectionId === collection.id}
                  onClick={() => setSection({ collectionId: collection.id })}
                />
              ))}
              {creatingCollection && (
                <input
                  autoFocus
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") createCollection()
                    if (e.key === "Escape") {
                      setCreatingCollection(false)
                      setNewCollectionName("")
                    }
                  }}
                  onBlur={createCollection}
                  placeholder="Collection name"
                  className="h-7 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              )}
              {!creatingCollection && collections.length === 0 && (
                <p className="px-2.5 py-1 text-xs text-muted-foreground">No collections yet.</p>
              )}
            </div>
          )}

          <NavItem
            icon={Trash2}
            label="Recently Deleted"
            count={deletedAssets.length}
            active={section === "recently-deleted"}
            onClick={() => setSection("recently-deleted")}
          />
        </div>

        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between px-2.5 py-1">
            <span className="text-xs font-semibold text-muted-foreground">Share Links</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Sort"
                className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ListFilter className="size-3.5" />
              </button>
              <button
                type="button"
                title="New share link"
                onClick={() => setSection("share-links")}
                className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
          <NavItem
            icon={List}
            label="All Share Links"
            count={shareLinks.length}
            active={section === "share-links"}
            onClick={() => setSection("share-links")}
          />
        </div>
      </div>

      {/* Main content */}
      <div
        className="relative flex min-w-0 flex-1 flex-col gap-4"
        onDragEnter={(e) => {
          if (!canUploadHere) return
          e.preventDefault()
          setDragDepth((d) => d + 1)
        }}
        onDragOver={(e) => {
          if (!canUploadHere) return
          e.preventDefault()
        }}
        onDragLeave={(e) => {
          if (!canUploadHere) return
          e.preventDefault()
          setDragDepth((d) => Math.max(0, d - 1))
        }}
        onDrop={handleDrop}
      >
        {dragDepth > 0 && canUploadHere && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-primary/5">
            <p className="text-sm font-semibold text-primary">Drop to upload</p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-semibold text-foreground">{sectionTitle}</h1>
          {section !== "recently-deleted" && (
            <div className="flex items-center gap-2.5">
              <div className="relative min-w-0 sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search files..."
                  className="h-9 w-full rounded-lg border border-border bg-background pr-3 pl-9 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
              {canUploadHere && (
                <Button onClick={() => fileInputRef.current?.click()} className="gap-1.5">
                  <CloudUpload className="size-4" />
                  Upload
                </Button>
              )}
            </div>
          )}
        </div>

        {section === "recently-deleted" ? (
          <RecentlyDeletedList assets={deletedAssets} onRestore={restore} onDeleteForever={permanentlyDelete} />
        ) : section === "share-links" ? (
          <ShareLinksList links={shareLinks} onCopy={copyShareLink} onRevoke={revokeShareLink} copiedLinkId={copiedLinkId} />
        ) : visibleAssets.length === 0 ? (
          <EmptyState
            hasQuery={query.trim().length > 0}
            showDemoCta={isEmptyWorkspace}
            onUploadClick={() => fileInputRef.current?.click()}
            onTryDemo={seedDemo}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
            {visibleAssets.map((asset) => (
              <FileCard
                key={asset.id}
                asset={asset}
                collections={collections}
                onOpen={asset.kind === "video" ? () => router.push(`/dashboard/files/${asset.id}`) : undefined}
                onDelete={() => softDelete(asset.id)}
                onAssign={(collectionId) => assignToCollection(asset.id, collectionId)}
                onCreateShareLink={() => createShareLink(asset)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyState({
  hasQuery,
  showDemoCta,
  onUploadClick,
  onTryDemo,
}: {
  hasQuery: boolean
  showDemoCta: boolean
  onUploadClick: () => void
  onTryDemo: () => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-border px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CloudUpload className="size-6" strokeWidth={1.75} />
      </span>
      {hasQuery ? (
        <p className="text-sm text-muted-foreground">No files match your search.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Drag files and folders to upload.</p>
          <Button onClick={onUploadClick}>Upload</Button>
        </>
      )}
      {showDemoCta && !hasQuery && (
        <div className="mt-2 text-sm text-muted-foreground">
          Want to start with an example?{" "}
          <button
            type="button"
            onClick={onTryDemo}
            className="inline-flex items-center gap-1 font-semibold text-primary hover:text-primary/80"
          >
            Try a demo project
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

function FileCard({
  asset,
  collections,
  onOpen,
  onDelete,
  onAssign,
  onCreateShareLink,
}: {
  asset: FileAsset
  collections: FileCollection[]
  onOpen?: () => void
  onDelete: () => void
  onAssign: (collectionId: string | null) => void
  onCreateShareLink: () => void
}) {
  const Icon = kindIcon[asset.kind]

  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div
        role={onOpen ? "button" : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (onOpen && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault()
            onOpen()
          }
        }}
        className={cn(
          "relative flex aspect-video items-center justify-center bg-muted/60",
          onOpen && "cursor-pointer"
        )}
      >
        {asset.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.previewUrl} alt={asset.name} className="size-full object-cover" />
        ) : (
          <Icon className="size-8 text-muted-foreground" strokeWidth={1.5} />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="secondary"
                size="icon-sm"
                onClick={(e: React.MouseEvent) => e.stopPropagation()}
                className="absolute top-1.5 right-1.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                aria-label="File actions"
              />
            }
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={onCreateShareLink}>
              <Link2 aria-hidden="true" />
              Create share link
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAssign(null)} disabled={!asset.collectionId}>
              <Folder aria-hidden="true" />
              Remove from collection
            </DropdownMenuItem>
            {collections
              .filter((c) => c.id !== asset.collectionId)
              .map((c) => (
                <DropdownMenuItem key={c.id} onClick={() => onAssign(c.id)}>
                  <Folder aria-hidden="true" />
                  Move to &quot;{c.name}&quot;
                </DropdownMenuItem>
              ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <p className="truncate text-sm font-medium text-foreground" title={asset.name}>
          {asset.name}
        </p>
        <p className="text-xs text-muted-foreground">
          {formatBytes(asset.sizeBytes)} &bull; {formatDateLabel(asset.createdAt)}
        </p>
      </div>
    </div>
  )
}

function RecentlyDeletedList({
  assets,
  onRestore,
  onDeleteForever,
}: {
  assets: FileAsset[]
  onRestore: (id: string) => void
  onDeleteForever: (id: string) => void
}) {
  if (assets.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <Trash2 className="size-6 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">Nothing in the trash.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">
      {assets.map((asset) => {
        const Icon = kindIcon[asset.kind]
        return (
          <div key={asset.id} className="flex items-center gap-3 px-4 py-3">
            <Icon className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{asset.name}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="size-3" />
                Deleted {asset.deletedAt ? formatDateLabel(asset.deletedAt) : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onRestore(asset.id)}>
              <RotateCcw className="size-3.5" />
              Restore
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              aria-label="Delete forever"
              onClick={() => onDeleteForever(asset.id)}
            >
              <X className="size-4" />
            </Button>
          </div>
        )
      })}
    </div>
  )
}

function ShareLinksList({
  links,
  onCopy,
  onRevoke,
  copiedLinkId,
}: {
  links: ShareLink[]
  onCopy: (link: ShareLink) => void
  onRevoke: (id: string) => void
  copiedLinkId: string | null
}) {
  if (links.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-6 py-12 text-center">
        <Link2 className="size-6 text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm text-muted-foreground">
          No share links yet. Create one from a file&apos;s menu in Assets.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">
      {links.map((link) => (
        <div key={link.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{link.fileName}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">{link.url}</p>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => onCopy(link)}>
            {copiedLinkId === link.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copiedLinkId === link.id ? "Copied" : "Copy"}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            aria-label="Revoke share link"
            onClick={() => onRevoke(link.id)}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}
    </div>
  )
}
