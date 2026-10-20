"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Building2, FolderKanban, FolderOpen } from "lucide-react"

import { projectFolderHref, useClientTree } from "@/lib/hooks/use-client-tree"
import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { withFolderScope } from "@/lib/folder-navigation"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"

const MAX_RESULTS = 12

interface Hit {
  key: string
  name: string
  /** What it is and where it lives — two names can be the same, the path is what tells them apart. */
  path: string
  href: string
  icon: typeof Building2
}

/**
 * VX-NAV-SEARCH-001 — finds a brand, a project or a task sub-folder and goes there. The navbar's search box used to
 * be a decoration: an input that accepted typing and did nothing with it.
 *
 * <p>It searches the tree the sidebar already holds, so it answers as you type without a request, and it is the same
 * set of things the sidebar shows — nothing appears here that you couldn't have clicked to.
 */
export default function NavSearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const { roots, foldersByClient } = useClientTree()
  const { workspaceId, profileFolders } = useActiveWorkspace()
  const sourceFolder = profileFolders.find((folder) => folder.id === workspaceId)
  const [query, setQuery] = useState("")
  // The (?) in the header would otherwise take the dialog's first focus; typing starts at once.
  const inputRef = useRef<HTMLInputElement>(null)

  const needle = query.trim().toLowerCase()
  const hits: Hit[] = []
  if (needle) {
    for (const root of roots) {
      if (root.name.toLowerCase().includes(needle)) {
        hits.push({
          key: `brand-${root.id}`,
          name: root.name,
          path: "Brand",
          href: `/dashboard/projects/${root.id}`,
          icon: Building2,
        })
      }
      const projects = root.children.length > 0 ? root.children : []
      for (const child of projects) {
        if (child.name.toLowerCase().includes(needle)) {
          hits.push({
            key: `project-${child.id}`,
            name: child.name,
            path: `${root.name} · Project`,
            href: `/dashboard/projects/${child.id}`,
            icon: FolderKanban,
          })
        }
      }
      for (const node of [root, ...projects]) {
        for (const folder of foldersByClient.get(node.id) ?? []) {
          if (!folder.name.toLowerCase().includes(needle)) continue
          hits.push({
            key: `folder-${folder.id}`,
            name: folder.name,
            path: `${node.name} · Task sub-folder`,
            href: projectFolderHref(node.id, folder.id),
            icon: FolderOpen,
          })
        }
      }
    }
  }

  function go(hit: Hit) {
    close()
    router.push(withFolderScope(hit.href, workspaceId))
  }

  /** Closing clears the query here rather than in an effect, so the next open starts empty either way. */
  function close() {
    setQuery("")
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-lg" initialFocus={inputRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Search brands and projects</DialogTitle>
            <HelpTip
              topic="Search brands and projects"
              content="Tasks and files have their own search on their own pages."
            />
          </div>
          {sourceFolder && <p className="text-sm text-muted-foreground">In {sourceFolder.name}</p>}
        </DialogHeader>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits.length > 0) go(hits[0])
          }}
          placeholder="Search brands, projects and sub-folders..."
          aria-label="Search brands and projects"
          className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
        />

        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {!needle ? (
            <p className="px-1 py-6 text-center text-sm text-muted-foreground">Type a name.</p>
          ) : hits.length === 0 ? (
            <p className="px-1 py-6 text-center text-sm text-muted-foreground">Nothing matches &ldquo;{query}&rdquo;.</p>
          ) : (
            hits.slice(0, MAX_RESULTS).map((hit, index) => {
              const Icon = hit.icon
              return (
                <button
                  key={hit.key}
                  type="button"
                  onClick={() => go(hit)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-left transition-colors hover:bg-muted/50",
                    index === 0 && "border-border bg-muted/40"
                  )}
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{hit.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{hit.path}</span>
                  </span>
                </button>
              )
            })
          )}
          {hits.length > MAX_RESULTS && (
            <p className="px-1 pt-1 text-xs text-muted-foreground">
              {hits.length - MAX_RESULTS} more match — keep typing to narrow it.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
