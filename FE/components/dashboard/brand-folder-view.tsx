"use client"

import { useRef, useState } from "react"
import { apiErrorMessage } from "@/lib/api-error-messages"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Building2, ChevronLeft, FolderClosed, MoreHorizontal, Pencil, Trash2 } from "lucide-react"

import { cn } from "@/lib/utils"
import { deleteBrandFolder, renameBrandFolder, setBrandFolder } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import ProjectsOverview from "@/components/dashboard/projects-overview"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** What a brand group is — the tip after the group's name. */
const FOLDER_HELP = "A brand group is a heading, so the brands keep everything they have."
const BRANDS_DIALOG_HELP =
  "Tick a brand to file it here; untick it to put it back at the top of the tree. A brand moves with its campaigns, projects and files — this only changes the heading it sits under."
const RENAME_DIALOG_HELP = "The brands inside keep their place — only the heading changes."

/**
 * VX-NAV-FOLDER-SAVED-001 — a brand folder's own page: Global View narrowed to one heading.
 *
 * <p>A folder holds brands, not projects, so the table below is every project of every brand filed here — a brand
 * with no campaigns is its own project, the same rule Global View uses. The folder is the only thing this page can
 * edit: renaming it, deleting it, and choosing which brands sit in it. Everything about a project stays on the
 * project's own page.
 */
export default function BrandFolderView({ folderId }: { folderId: string }) {
  const router = useRouter()
  const {
    workspaceId,
    profile,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const {
    roots,
    enabled,
    canManage,
    reload,
    applyUpdate,
    brandFolders,
    brandFoldersLoaded,
    reloadBrandFolders,
  } = useClientTree()

  // Folder writes are profile ADMIN+ on the server (the same gate as every other client-tree write) — and workspace
  // admin work: an editor sees the folder (cut to their own brands) but doesn't change it.
  const canEdit = canManage && (profile?.role === "OWNER" || profile?.role === "ADMIN")

  const [renameOpen, setRenameOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState("")
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [brandsOpen, setBrandsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Brand ids with a move in flight, so a double click can't fire the same write twice. */
  const [moving, setMoving] = useState<number[]>([])
  // The rename dialog opens on its field (its header's (?) would otherwise take the first focus).
  const renameInputRef = useRef<HTMLInputElement>(null)
  // The brands dialog opens on its first checkbox, as it did before the (?) joined its header.
  const brandListRef = useRef<HTMLUListElement>(null)

  const folder = brandFolders.find((f) => f.id === folderId) ?? null
  const brands = roots.filter((r) => r.brandFolderId === folderId)
  const projectCount = brands.reduce((total, brand) => total + Math.max(brand.children.length, 1), 0)

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />

  // Until the member's role is known there is no tree to look the folder up in.
  if (!enabled) {
    return <p className="text-sm text-muted-foreground">Loading…</p>
  }

  if (!folder) {
    // Until the list has answered, "not in it" only means "not known yet".
    if (!brandFoldersLoaded) return <p className="text-sm text-muted-foreground">Loading…</p>
    return (
      <div className="flex flex-col items-start gap-1">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-medium">This brand group no longer exists.</p>
          <HelpTip
            label="About this missing brand group"
            content="It may have been deleted — the brands that were in it are back at the top of the Global View, with everything under them untouched."
          />
        </div>
        <Link
          href="/dashboard/tasks"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          <ChevronLeft className="size-3.5" aria-hidden="true" />
          Global View
        </Link>
      </div>
    )
  }

  async function submitRename() {
    if (!workspaceId || !folder) return
    const name = renameDraft.trim()
    if (!name) return
    setBusy(true)
    setError(null)
    try {
      await renameBrandFolder(workspaceId, folder.id, { name })
      reloadBrandFolders()
      setRenameOpen(false)
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't rename the brand group."))
    } finally {
      setBusy(false)
    }
  }

  async function submitDelete() {
    if (!workspaceId || !folder) return
    setBusy(true)
    setError(null)
    try {
      await deleteBrandFolder(workspaceId, folder.id)
      reloadBrandFolders()
      // The brands kept everything; only their heading is gone, so the tree has to be re-read.
      reload()
      setDeleteOpen(false)
      // This page is the folder, so there is nothing left to stand on.
      router.push("/dashboard/tasks")
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't delete the brand group."))
      setBusy(false)
    }
  }

  /** Files a brand into this folder, or takes it out — the same one write either way. */
  async function toggleBrand(brandId: number, inFolder: boolean) {
    if (!workspaceId || !folder) return
    setMoving((prev) => [...prev, brandId])
    try {
      const res = await setBrandFolder(workspaceId, brandId, { brandFolderId: inFolder ? folder.id : null })
      applyUpdate(res.data)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't move the brand",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setMoving((prev) => prev.filter((id) => id !== brandId))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/dashboard/tasks"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" />
            Global View
          </Link>
          <div className="mt-1 flex items-center gap-2">
            <h1 className="flex min-w-0 items-center gap-2 font-heading text-2xl font-semibold text-foreground">
              <FolderClosed className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{folder.name}</span>
            </h1>
            <HelpTip label="About brand groups" content={FOLDER_HELP} />
            <Badge variant="secondary" className="shrink-0 rounded-full px-2.5 py-1">
              {brands.length} {brands.length === 1 ? "brand" : "brands"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {projectCount} project{projectCount === 1 ? "" : "s"} in this group
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setBrandsOpen(true)}>
              <Building2 className="size-4" />
              Brands in this group
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon" aria-label={`${folder.name} actions`} />}
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem
                  onClick={() => {
                    setRenameDraft(folder.name)
                    setError(null)
                    setRenameOpen(true)
                  }}
                >
                  <Pencil aria-hidden="true" />
                  Rename brand group
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setError(null)
                    setDeleteOpen(true)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                  Delete brand group
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {workspaceId && (
        <ProjectsOverview
          workspaceId={workspaceId}
          brandFolderId={folder.id}
          emptyMessage={
            canEdit
              ? "No brands are filed here yet. Use “Brands in this group” to move some in."
              : "No brands are filed here yet."
          }
        />
      )}

      {/* The brands of this folder, chosen from every brand in the workspace — one write per row, applied as it's
          clicked, because a Save button over a list of independent moves only hides which one failed. */}
      <Dialog open={brandsOpen} onOpenChange={(open) => !open && setBrandsOpen(false)}>
        <DialogContent
          className="sm:max-w-md"
          initialFocus={() => brandListRef.current?.querySelector<HTMLElement>('[role="checkbox"]') ?? true}
        >
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Brands in “{folder.name}”</DialogTitle>
              <HelpTip topic="Brands in this group" content={BRANDS_DIALOG_HELP} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{BRANDS_DIALOG_HELP}</DialogDescription>
          </DialogHeader>
          {roots.length === 0 ? (
            <p className="text-sm text-muted-foreground">There are no brands in this folder yet.</p>
          ) : (
            <ul ref={brandListRef} className="-mx-2 flex max-h-80 flex-col overflow-y-auto px-2">
              {roots.map((brand) => {
                const inFolder = brand.brandFolderId === folderId
                const elsewhere =
                  !inFolder && brand.brandFolderId
                    ? brandFolders.find((f) => f.id === brand.brandFolderId)?.name ?? null
                    : null
                const busyRow = moving.includes(brand.id)
                return (
                  <li key={brand.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-muted/50",
                        busyRow && "opacity-60"
                      )}
                    >
                      <Checkbox
                        checked={inFolder}
                        disabled={busyRow}
                        onCheckedChange={(checked) => void toggleBrand(brand.id, checked)}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{brand.name}</span>
                        {elsewhere && (
                          <span className="truncate text-xs text-muted-foreground">Currently in {elsewhere}</span>
                        )}
                      </span>
                      {/* A brand with no campaigns is its own project — the same count Global View shows. */}
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {Math.max(brand.children.length, 1)} project
                        {Math.max(brand.children.length, 1) === 1 ? "" : "s"}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setBrandsOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={renameOpen} onOpenChange={(open) => !open && !busy && setRenameOpen(false)}>
        <DialogContent className="sm:max-w-md" initialFocus={renameInputRef}>
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Rename brand group</DialogTitle>
              <HelpTip topic="Rename brand group" content={RENAME_DIALOG_HELP} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{RENAME_DIALOG_HELP}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void submitRename()
            }}
          >
            <Label htmlFor="velox-folder-page-name">Brand group name</Label>
            <Input
              ref={renameInputRef}
              id="velox-folder-page-name"
              autoFocus
              value={renameDraft}
              maxLength={60}
              onChange={(e) => {
                setRenameDraft(e.target.value)
                setError(null)
              }}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </form>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy || !renameDraft.trim()} onClick={() => void submitRename()}>
              {busy ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={(open) => !open && !busy && setDeleteOpen(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete brand group “{folder.name}”?</DialogTitle>
            <DialogDescription>
              Only the heading goes. The {brands.length} brand{brands.length === 1 ? "" : "s"} filed under it move
              back to the top of the tree, with their projects, tasks and files untouched.
            </DialogDescription>
          </DialogHeader>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => void submitDelete()}>
              {busy ? "Deleting..." : "Delete brand group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
