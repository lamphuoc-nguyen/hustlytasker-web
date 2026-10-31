"use client"

import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Building,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Menu,
  MessagesSquare,
  Trash2,
  MailCheck,
  FolderOpen,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { isReviewPageFromStorage } from "@/lib/review-origin"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMyInvitations } from "@/lib/hooks/use-my-invitations"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { PRODUCT_WORDMARK } from "@/components/brand/product-logo"
import { BrandMark, NavLink } from "@/components/shell/app-sidebar"
import {
  FILES_HREF,
  MY_PAY_LABEL,
  TASK_REQUESTS_HREF,
  lockedSentence,
  navItemsInGroup,
  pageAccess,
  type NavItem,
  type PageAccess,
} from "@/lib/dashboard-nav"
import { SIDEBAR_TOGGLE_SHORTCUT, useSidebarMinimized } from "@/lib/hooks/use-sidebar-minimized"
import { useHoverPeek } from "@/lib/hooks/use-hover-peek"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useLastProject } from "@/lib/hooks/use-last-project"
import ShellRail, { ShellBottomBar, type RailItem } from "@/components/shell/shell-rail"
import HqBoardTree from "@/components/dashboard/hq/hq-board-tree"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { HelpTip } from "@/components/ui/help-tip"
import { LOCK_BADGE_GROUP, LOCKED_ENTRY_TONE, LockBadge } from "@/components/ui/lock-badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import ProjectTreePanel from "@/components/dashboard/project-tree-panel"
import { ACCESS_CHECK_FAILED, useExplainTip, type MenuPages } from "@/components/dashboard/account-menu"

const HQ_HREF = "/dashboard/hq"
/** Velox Discussions (VX-D30) — project channels, client conversations, direct messages. */
const DISCUSSIONS_HREF = "/dashboard/discussions"
// The agency's internal boards — first in the HQ panel, above the workspace pages it still lists.
const HQ_NAV_ITEM: NavItem = {
  label: "Headquarters",
  href: HQ_HREF,
  icon: Building,
}
const MY_INVITATIONS_NAV_ITEM: NavItem = {
  label: "My Invitations",
  href: "/dashboard/my-invitations",
  icon: MailCheck,
}

const BRAND = PRODUCT_WORDMARK

const TRASH_HREF = "/dashboard/trash"
/**
 * Trash as a page entry, so the rail decides it with the same `pageAccess` as every other page: its route is
 * `AdminOnlyGate allowWorkspaceManager` (app/(dashboard)/dashboard/trash/page.tsx), the menu rule below, and every tab
 * reads the same board-manager endpoints as Files.
 */
export const TRASH_NAV_ITEM: NavItem = {
  label: "Trash",
  href: TRASH_HREF,
  icon: Trash2,
  fullAccessOnly: true,
  workspaceManagerAllowed: true,
}

const OPEN: PageAccess = { kind: "open" }

const PANEL_ID = "dashboard-side-panel"
const EXPAND_BUTTON_ID = "dashboard-side-panel-expand"

type RailSection = "projects" | "hq" | "discussion" | "storage" | "trash"

export function sectionFor(pathname: string, search = ""): RailSection {
  // Video review R1 (V11): a review page opened from Storage (`?from=files`) stays in Storage — not the Projects tree of
  // some unrelated project.
  if (isReviewPageFromStorage(pathname, search)) return "storage"
  // A brand folder's page is part of the project tree too — opening one must not swap the tree for the pages list.
  if (
    pathname === "/dashboard/tasks" ||
    pathname.startsWith("/dashboard/tasks/") ||
    pathname.startsWith("/dashboard/projects") ||
    pathname.startsWith("/dashboard/brand-folders") ||
    pathname.startsWith("/dashboard/folders/")
  ) {
    return "projects"
  }
  if (pathname.startsWith(DISCUSSIONS_HREF)) return "discussion"
  if (pathname.startsWith(FILES_HREF)) return "storage"
  if (pathname.startsWith(TRASH_HREF)) return "trash"
  return "hq"
}

// The address's query, read without useSearchParams (which would need a Suspense boundary around the whole sidebar). A
// navigation re-renders the sidebar through usePathname, and the snapshot is re-read on every render; Back/Forward are
// heard directly. The server has no query: the section follows the path until hydration.
function subscribeToHistory(onChange: () => void) {
  window.addEventListener("popstate", onChange)
  return () => window.removeEventListener("popstate", onChange)
}

function useLocationSearch(): string {
  return useSyncExternalStore(
    subscribeToHistory,
    () => window.location.search,
    () => ""
  )
}

interface DashboardSidebarProps {
  /**
   * Who may open which page (D2): the shell's `useMenuPages`, the same viewer the account menu and HQ's tiles decide
   * with. Every page entry here — the Browse sheet's pages and the rail's Trash — is `pageAccess` of it.
   */
  pages: MenuPages
  /** The account menu, pinned to the foot of the rail. */
  account: React.ReactNode
}

/**
 * The Velox sidebar: a fixed 60px icon rail plus a 246px panel (306px open, 60px minimized). The panel
 * follows the rail — the client tree under Projects, the workspace pages everywhere else — so every page
 * the old hover rail linked to is still one click away until HQ gets its own design.
 */
export default function DashboardSidebar({ pages, account }: DashboardSidebarProps) {
  const pathname = usePathname()
  const { invitations: myInvitations } = useMyInvitations()
  const { workspaceId, profile } = useActiveWorkspace()
  const { viewer, checkFailed, onAskNamesWanted } = pages
  // The inbox count is workspace ADMIN+ server-side — the same gate the Task Requests page is shown under.
  const pendingClientRequests = usePendingClientRequestCount(workspaceId, viewer.canManageWorkspace)
  const [minimized, setMinimized] = useSidebarMinimized()
  // Focus follows a toggle — collapsing lands on the Expand control, expanding on the panel's first control — so a
  // keyboard user never ends up on <body>. Only on a toggle, never on a page load that restores the stored state.
  const toggleMinimized = useCallback(
    (next: boolean) => {
      setMinimized(next)
      // After React commits the toggle (a timeout, not rAF — rAF never fires in a hidden tab).
      setTimeout(() => {
        const target = next
          ? document.getElementById(EXPAND_BUTTON_ID)
          : document.querySelector<HTMLElement>(`#${PANEL_ID} a, #${PANEL_ID} button, #${PANEL_ID} input`)
        target?.focus()
      }, 0)
    },
    [setMinimized]
  )

  // Ctrl+\ (Cmd+\ on a Mac) collapses and expands from anywhere — except while typing.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "\\" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true']")) return
      e.preventDefault()
      toggleMinimized(!minimized)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [minimized, toggleMinimized])
  // While minimized, hovering the rail peeks the panel open over the page. Never while it's pinned
  // open — there'd be nothing to peek — and never stored, so a peek can't become a state you're stuck in.
  const peek = useHoverPeek(minimized)
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)
  // Following a link inside the phone panel closes it — adjusted during render, no effect needed.
  const [panelPathname, setPanelPathname] = useState(pathname)
  if (pathname !== panelPathname) {
    setPanelPathname(pathname)
    setMobilePanelOpen(false)
    peek.close()
  }

  const section = sectionFor(pathname, useLocationSearch())
  const lastProject = useLastProject()
  const { byId: clientsById, loading: clientsLoading, enabled: clientsEnabled } = useClientTree()
  // Trust the remembered project only once the tree says it's still there (deleted, moved agency, lost access).
  const lastProjectExists =
    lastProject.projectId != null && clientsEnabled && !clientsLoading && clientsById.has(lastProject.projectId)
  // Trash reads the same workspace-manager endpoints as Files (cancelled tasks, client and file trash). D2: someone who
  // may not open it sees it locked in its place instead of not at all; while it isn't known, it isn't drawn.
  const trashAccess = pageAccess(TRASH_NAV_ITEM, viewer)

  // VX-D31: Projects reopens the project you were last in (if it still exists), not the task list.
  const railItems: RailItem[] = [
    {
      key: "projects",
      label: "Projects",
      icon: FolderKanban,
      href: lastProject.path && lastProjectExists ? lastProject.path : "/dashboard/tasks",
      active: section === "projects",
    },
    { key: "hq", label: "HQ", icon: Building, href: HQ_HREF, active: section === "hq", badge: pendingClientRequests },
    {
      key: "discussion",
      label: "Chat",
      icon: MessagesSquare,
      href: DISCUSSIONS_HREF,
      active: section === "discussion",
    },
  ]
  // Files is every member's: an editor reads the files of their own projects and tasks (the server cuts the tree).
  const storageItem: RailItem = { key: "storage", label: "Files", icon: FolderOpen, href: FILES_HREF, active: section === "storage" }
  const trashItem: RailItem | null =
    trashAccess.kind === "open"
      ? { key: "trash", label: "Trash", icon: Trash2, href: TRASH_HREF, active: section === "trash" }
      : null
  const browseItem: RailItem = {
    key: "browse",
    label: "Browse",
    icon: Menu,
    onClick: () => {
      setMobilePanelOpen(true)
      onAskNamesWanted?.()
    },
  }
  // The rail has no slot for a locked entry of its own, so a locked Trash sits at the head of the account slot: on the
  // rail right under Storage, on the phone bar right before the account — where an open Trash sits for everyone (the
  // phone bar puts Browse before Trash for every role, so the order never depends on who is looking).
  const lockedTrash = (placement: "rail" | "bar") =>
    trashAccess.kind === "locked" ? (
      <LockedRailEntry
        item={TRASH_NAV_ITEM}
        sentence={lockedSentence(TRASH_NAV_ITEM, trashAccess)}
        placement={placement}
        onExplain={onAskNamesWanted}
      />
    ) : null

  // D2: the Browse sheet lists the same pages as HQ, in HQ's two groups (D5) and in HQ's order; each one is open,
  // locked or "My pay" exactly as its HQ tile is.
  const entriesOf = (items: NavItem[]): PageEntry[] =>
    items.map((item) => ({
      item,
      access: pageAccess(item, viewer),
      badge: item.href === TASK_REQUESTS_HREF ? pendingClientRequests : undefined,
    }))
  const navSections: PageSection[] = [
    {
      entries: [
        { item: HQ_NAV_ITEM, access: OPEN },
        { item: MY_INVITATIONS_NAV_ITEM, access: OPEN, badge: myInvitations.length },
      ],
    },
    { heading: "Production", entries: entriesOf(navItemsInGroup("production")) },
    { heading: "Admin", entries: entriesOf(navItemsInGroup("admin")) },
  ]

  // Discussion (its conversations), Storage (its folders) and Trash bring their own lists where this panel would be,
  // as on the reference — a second column of unrelated pages beside them only pushed the page off the screen. HQ has
  // none either (Timeliner): its boards and the back-office pages are on the HQ page itself. On a phone the "Browse"
  // sheet still lists the pages.
  const hasPanel = section === "projects"

  const panel = (onMinimize: () => void) =>
    section === "projects" ? (
      <ProjectTreePanel brand={BRAND} onMinimize={onMinimize} />
    ) : (
      <NavPanel
        sections={navSections}
        pathname={pathname}
        checkFailed={checkFailed}
        onMinimize={onMinimize}
        // VX-E20: under HQ, the boards as a tree right below Headquarters.
        boards={section === "hq" && profile ? <HqBoardTree profileId={profile.id} pathname={pathname} /> : null}
      />
    )

  return (
    <>
      {/* Phone layout (below md): the same sections along the bottom, the panel as a sheet from the left. */}
      <ShellBottomBar
        items={[...railItems, storageItem, browseItem, ...(trashItem ? [trashItem] : [])]}
        footer={
          <>
            {lockedTrash("bar")}
            {account}
          </>
        }
      />
      <Sheet open={mobilePanelOpen} onOpenChange={setMobilePanelOpen}>
        <SheetContent side="left" showCloseButton={false} className="w-[246px] p-0 md:hidden">
          <SheetTitle className="sr-only">{section === "projects" ? "Projects" : "Pages"}</SheetTitle>
          {panel(() => setMobilePanelOpen(false))}
        </SheetContent>
      </Sheet>

      <aside
        // A peeked panel floats over the page, and this box is the layer it paints in: above the navbar (z-40) and the
        // list's scrollbar (z-20), which would cover its top and bottom, but under dialogs and menus (z-50).
        className={cn("sticky top-0 hidden h-dvh shrink-0 md:flex", minimized && peek.open ? "z-45" : "z-20")}
        // The whole region holds the peek open: the rail, the strip, and the panel floating beside them.
        {...peek.handlers}
      >
        <ShellRail
          logo={
            <Link href="/dashboard/tasks" title={BRAND}>
              <BrandMark />
            </Link>
          }
          items={railItems}
          bottomItems={[storageItem, ...(trashItem ? [trashItem] : [])]}
          footer={
            trashAccess.kind === "locked" ? (
              // The slot's own top margin sits between Storage and the locked Trash; it goes back under Trash, so the
              // rail reads Storage, Trash, Account with the spacing an open Trash has.
              <div className="-mt-2 flex flex-col items-center">
                {lockedTrash("rail")}
                <div className="mt-3">{account}</div>
              </div>
            ) : (
              account
            )
          }
        />
        {!hasPanel ? null : minimized ? (
          <>
            {/* Collapsed as the client rail is: hovering opens it. This slim edge is the way to keep it open — a real button, labelled, reachable by Tab. */}
            <div className="flex w-4 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar pt-3">
              <button
                id={EXPAND_BUTTON_ID}
                type="button"
                onClick={() => toggleMinimized(false)}
                aria-expanded={peek.open}
                aria-controls={PANEL_ID}
                aria-keyshortcuts={SIDEBAR_TOGGLE_SHORTCUT.aria}
                aria-label={`Keep ${section === "projects" ? "projects" : "pages"} open`}
                title={`Keep ${section === "projects" ? "projects" : "pages"} open (${SIDEBAR_TOGGLE_SHORTCUT.label})`}
                className="rounded-md py-1.5 text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {/*
              The peeked panel is absolutely positioned so the page underneath never reflows: a panel
              that pushed the content aside on hover would shift the very thing you were reading every
              time the pointer crossed the rail. It is always mounted (so its tree, scroll position and
              open rows survive a peek) and slid out of sight when shut — `invisible` rather than
              `hidden` so nothing inside it is focusable while it's away.
            */}
            <div
              id={PANEL_ID}
              data-peek={peek.open ? "open" : "closed"}
              className={cn(
                "absolute top-0 left-full z-30 flex h-dvh",
                "motion-safe:transition-[transform,opacity] motion-safe:duration-150",
                peek.open
                  ? "translate-x-0 opacity-100 shadow-xl shadow-black/20"
                  : "pointer-events-none invisible -translate-x-2 opacity-0"
              )}
            >
              {panel(() => peek.close())}
            </div>
          </>
        ) : (
          <div id={PANEL_ID} className="flex">
            {panel(() => toggleMinimized(true))}
          </div>
        )}
      </aside>
    </>
  )
}

/** One page in the Browse sheet: its entry, what the viewer gets from it (`pageAccess`) and an optional count. */
interface PageEntry {
  item: NavItem
  access: PageAccess
  badge?: number
}

interface PageSection {
  /** Omit for an unlabelled group. */
  heading?: string
  entries: PageEntry[]
}

/**
 * The pages as a plain list (the phone's Browse sheet): HQ and invitations, then HQ's Production and Admin groups with
 * every page in them — open ones as links, a locked one in its place with the corner lock and its reason behind a (?),
 * Salary as "My pay" for someone who isn't a payroll reader, and an undecided one as its name alone.
 */
function NavPanel({
  sections,
  pathname,
  checkFailed,
  onMinimize,
  boards,
}: {
  sections: PageSection[]
  pathname: string
  checkFailed: boolean
  onMinimize: () => void
  boards?: React.ReactNode
}) {
  return (
    <div className="flex h-full w-[246px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-12 items-center px-4">
        <Link href="/dashboard/tasks" className="font-heading text-lg font-bold tracking-tight">
          {BRAND}
        </Link>
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
        {sections.map((section, index) => (
          <div key={section.heading ?? index} className="contents">
            <div role={section.heading ? "group" : undefined} aria-label={section.heading} className="flex flex-col gap-0.5">
              {section.heading && (
                <span aria-hidden="true" className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
                  {section.heading}
                </span>
              )}
              {section.entries.map((entry) => (
                <PageRow key={entry.item.href} entry={entry} pathname={pathname} checkFailed={checkFailed} />
              ))}
            </div>
            {index === 0 && boards}
          </div>
        ))}
      </nav>
      <div className="mx-3 flex justify-end border-t border-sidebar-border py-3 text-xs">
        <button
          type="button"
          onClick={onMinimize}
          aria-expanded
          aria-keyshortcuts={SIDEBAR_TOGGLE_SHORTCUT.aria}
          title={`Collapse to the icon rail (${SIDEBAR_TOGGLE_SHORTCUT.label})`}
          className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground"
        >
          Minimize
          <ChevronLeft className="size-3" />
        </button>
      </div>
    </div>
  )
}

/** NavLink's row (components/shell/app-sidebar.tsx), for the Browse rows that aren't links. */
const ROW = "relative flex items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium"

/** One page in the Browse sheet: a link (open, or "My pay"), a locked row, or its name alone while undecided. */
function PageRow({ entry, pathname, checkFailed }: { entry: PageEntry; pathname: string; checkFailed: boolean }) {
  const { item, access, badge } = entry
  if (access.kind === "locked") return <LockedPageRow item={item} sentence={lockedSentence(item, access)} />
  if (access.kind === "unknown") return <PendingPageRow item={item} checkFailed={checkFailed} />
  const label = access.kind === "myPay" ? MY_PAY_LABEL : item.label
  return <NavLink item={{ ...item, label, badge }} expanded pathname={pathname} />
}

/**
 * A page the viewer may not open, in its place: not a link, `aria-disabled`, focusable and read as "<Page>, locked", on
 * the locked entry's paper with a dashed edge and the glowing lock; the page's hint and the reason sit behind its (?),
 * which is also the name's description — the same as the page's HQ tile.
 */
function LockedPageRow({ item, sentence }: { item: NavItem; sentence: string }) {
  const descriptionId = useId()
  const Icon = item.icon
  return (
    <div
      data-access="locked"
      className={cn(
        ROW,
        // 7 px + the 1 px edge: as tall as a link row.
        "border border-border py-[7px]",
        LOCK_BADGE_GROUP,
        LOCKED_ENTRY_TONE.surface,
        LOCKED_ENTRY_TONE.edge,
        LOCKED_ENTRY_TONE.cursor,
        "has-[[data-slot=locked-page]:focus-visible]:ring-2 has-[[data-slot=locked-page]:focus-visible]:ring-ring/50"
      )}
    >
      <Icon className="size-[18px] shrink-0 text-muted-foreground" />
      <span
        data-slot="locked-page"
        role="link"
        aria-disabled="true"
        tabIndex={0}
        aria-describedby={descriptionId}
        className={cn("min-w-0 flex-1 truncate outline-none", LOCKED_ENTRY_TONE.name, LOCKED_ENTRY_TONE.cursor)}
      >
        {item.label}
        <span className="sr-only">, locked</span>
      </span>
      <HelpTip topic={item.label} content={item.hint ? [item.hint, sentence] : sentence} descriptionId={descriptionId} />
      <LockBadge />
    </div>
  )
}

/** Not decided yet (account or board access loading, or unreadable): the name alone — no link, no lock. */
function PendingPageRow({ item, checkFailed }: { item: NavItem; checkFailed: boolean }) {
  const Icon = item.icon
  const tip = checkFailed ? (item.hint ? [item.hint, ACCESS_CHECK_FAILED] : ACCESS_CHECK_FAILED) : null
  return (
    <div data-access="unknown" className={cn(ROW, "py-2 text-muted-foreground")}>
      <Icon className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {tip && <HelpTip topic={item.label} content={tip} />}
    </div>
  )
}

/** RailButton's look (components/shell/shell-rail.tsx), for the one rail entry that isn't a link or a button. */
const RAIL_ENTRY = "relative flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] leading-[1.15] font-semibold"
const RAIL_PLACEMENT = { rail: "w-[58px]", bar: "max-w-[64px] min-w-0 flex-1" } as const

/**
 * A locked rail (or phone bar) entry: the section's icon and label on the locked entry's paper with a dashed edge and
 * the glowing corner lock — not a link, `aria-disabled`, reachable with Tab and read as "<Page>, locked". The rail has
 * no room for a (?), so the reason is the entry's description and a tooltip: hover, focus, Enter, a press or a tap.
 */
function LockedRailEntry({
  item,
  sentence,
  placement,
  onExplain,
}: {
  item: NavItem
  sentence: string
  placement: "rail" | "bar"
  /** The reason is being shown: the "Ask …" names may be read now. */
  onExplain?: () => void
}) {
  const descriptionId = useId()
  const tip = useExplainTip(onExplain)
  const Icon = item.icon
  return (
    <>
      <Tooltip open={tip.open} onOpenChange={tip.onOpenChange}>
        <TooltipTrigger
          closeOnClick={false}
          render={
            <span
              data-access="locked"
              role="link"
              aria-disabled="true"
              tabIndex={0}
              aria-describedby={descriptionId}
              {...tip.triggerProps}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return
                event.preventDefault()
                tip.onOpenChange(true)
              }}
              className={cn(
                RAIL_ENTRY,
                RAIL_PLACEMENT[placement],
                "border border-border",
                LOCK_BADGE_GROUP,
                LOCKED_ENTRY_TONE.surface,
                LOCKED_ENTRY_TONE.edge,
                LOCKED_ENTRY_TONE.name,
                LOCKED_ENTRY_TONE.cursor,
                "outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              )}
            />
          }
        >
          <Icon className="size-[18px] shrink-0" />
          <span data-slot="rail-label" className="line-clamp-2 max-w-full text-center break-words hyphens-auto">
            {item.label}
            <span className="sr-only">, locked</span>
          </span>
          {/* Inside the 60 px rail's edge (the entry is 58 px), over the icon's corner. */}
          <LockBadge className="absolute -top-1.5 right-0.5" />
        </TooltipTrigger>
        <TooltipContent
          side={placement === "rail" ? "right" : "top"}
          className="block max-w-[min(300px,calc(100vw-2rem))] text-pretty"
        >
          {sentence}
        </TooltipContent>
      </Tooltip>
      {/* The reason for assistive tech, whether or not the tooltip shows. */}
      <span id={descriptionId} hidden>
        {sentence}
      </span>
    </>
  )
}
