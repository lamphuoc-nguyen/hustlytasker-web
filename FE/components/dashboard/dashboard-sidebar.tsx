"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Building, FolderKanban, FolderOpen, Menu, MessagesSquare, Trash2 } from "lucide-react"

import { HOME_PATH } from "@/lib/routes"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { BrandMark } from "@/components/shell/app-sidebar"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useLastProject } from "@/lib/hooks/use-last-project"
import ShellRail, { ShellBottomBar, type RailItem } from "@/components/shell/shell-rail"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import ProjectTreePanel from "@/components/dashboard/project-tree-panel"

const FILES_HREF = "/files"
const HQ_HREF = "/hq"
/** Velox Discussions (VX-D30) — project channels, client conversations, direct messages. */
const DISCUSSIONS_HREF = "/discussions"
const TRASH_HREF = "/trash"

const BRAND = "velox."

type RailSection = "projects" | "hq" | "discussion" | "storage" | "trash"

function sectionFor(pathname: string): RailSection {
  if (pathname === "/tasks" || pathname.startsWith("/projects")) return "projects"
  if (pathname.startsWith(DISCUSSIONS_HREF)) return "discussion"
  if (pathname.startsWith(FILES_HREF)) return "storage"
  if (pathname.startsWith(TRASH_HREF)) return "trash"
  return "hq"
}

interface DashboardSidebarProps {
  /** Full-access accounts (UserRole.ADMIN) see every item; everyone else only sees the rest. */
  hasFullAccess: boolean
  /** Whether the caller is OWNER/ADMIN of the active workspace. */
  canManageWorkspace: boolean
  /** The account menu, pinned to the foot of the rail. */
  account: React.ReactNode
}

/**
 * The Velox sidebar: a fixed 60px icon rail everywhere, and — only under Projects — the brand/campaign tree docked
 * beside it (on a phone, a sheet from the bottom bar's Browse). HQ, Discussion, Storage and Trash have no panel: each
 * page carries its own navigation (HQ lists its boards), and every other page is in the Settings modal (account menu
 * → Settings). The panel that used to slide out over those sections had come down to a single link to HQ, which the
 * rail already is.
 */
export default function DashboardSidebar({
  hasFullAccess,
  canManageWorkspace,
  account,
}: DashboardSidebarProps) {
  const pathname = usePathname()
  const { workspaceId } = useActiveWorkspace()
  // The inbox count is workspace ADMIN+ server-side — the same gate the Task Requests page is shown under.
  const pendingClientRequests = usePendingClientRequestCount(workspaceId, canManageWorkspace)
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  // Following a link inside the phone panel closes it — adjusted during render, no effect needed.
  const [panelPathname, setPanelPathname] = useState(pathname)
  if (pathname !== panelPathname) {
    setPanelPathname(pathname)
    setMobilePanelOpen(false)
  }

  const section = sectionFor(pathname)
  const hasPanel = section === "projects"
  const lastProject = useLastProject()
  const { byId: clientsById, loading: clientsLoading, enabled: clientsEnabled } = useClientTree()
  // Trust the remembered project only once the tree says it's still there (deleted, moved agency, lost access).
  const lastProjectExists =
    lastProject.projectId != null && clientsEnabled && !clientsLoading && clientsById.has(lastProject.projectId)
  // Files is workspace-manager territory server-side (and open to full-access accounts), as its page gate says.
  const canSeeFiles = hasFullAccess || canManageWorkspace
  // Trash reads the same workspace-manager endpoints as Files (cancelled tasks, client and file trash).
  const canSeeTrash = canSeeFiles

  // VX-D31: Projects reopens the project you were last in (if it still exists), not the task list.
  const railItems: RailItem[] = [
    {
      key: "projects",
      label: "Projects",
      icon: FolderKanban,
      href: lastProject.path && lastProjectExists ? lastProject.path : "/tasks",
      active: section === "projects",
    },
    { key: "hq", label: "HQ", icon: Building, href: HQ_HREF, active: section === "hq", badge: pendingClientRequests },
    {
      key: "discussion",
      label: "Discussion",
      icon: MessagesSquare,
      href: DISCUSSIONS_HREF,
      active: section === "discussion",
    },
  ]
  const railBottomItems: RailItem[] = [
    { key: "storage", label: "Storage", icon: FolderOpen, href: canSeeFiles ? FILES_HREF : undefined, active: section === "storage" },
    { key: "trash", label: "Trash", icon: Trash2, href: canSeeTrash ? TRASH_HREF : undefined, active: section === "trash" },
  ]

  return (
    <>
      {/* Phone layout (below md): the same sections along the bottom; Browse opens the Projects tree as a sheet. */}
      <ShellBottomBar
        items={[
          ...railItems,
          ...railBottomItems,
          ...(hasPanel
            ? [{ key: "browse", label: "Browse", icon: Menu, onClick: () => setMobilePanelOpen(true) }]
            : []),
        ]}
        footer={account}
      />
      {hasPanel && (
        <Sheet open={mobilePanelOpen} onOpenChange={setMobilePanelOpen}>
          <SheetContent side="left" showCloseButton={false} className="w-[246px] p-0 md:hidden">
            <SheetTitle className="sr-only">Projects</SheetTitle>
            <ProjectTreePanel brand={BRAND} />
          </SheetContent>
        </Sheet>
      )}

      <aside className="sticky top-0 z-20 hidden h-dvh shrink-0 md:flex">
        <ShellRail
          logo={
            <Link href={HOME_PATH} title={BRAND}>
              <BrandMark />
            </Link>
          }
          items={railItems}
          bottomItems={railBottomItems}
          footer={account}
        />
        {/* Projects: the tree docked in the layout like the rail, so the page sits beside it rather than under it. */}
        {hasPanel && (
          <div className="flex h-dvh">
            <ProjectTreePanel brand={BRAND} />
          </div>
        )}
      </aside>
    </>
  )
}
