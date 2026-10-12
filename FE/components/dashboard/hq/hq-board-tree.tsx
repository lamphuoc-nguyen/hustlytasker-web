"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronDown, ChevronRight, ClipboardList } from "lucide-react"

import { getHq } from "@/lib/api"
import type { HqBoard, HqOverview } from "@/lib/api"
import { cn } from "@/lib/utils"

const HQ_PREFIX = "/dashboard/hq"
const BOARDS_CHANGED = "hq:boards-changed"

/**
 * Tells the tree its list is stale — for changes that don't navigate: a board or folder created, renamed, moved or
 * deleted on the HQ page, an item added on a board (its count).
 */
export function notifyHqBoardsChanged() {
  window.dispatchEvent(new Event(BOARDS_CHANGED))
}

/**
 * VX-E20 — the HQ boards as a tree in the side panel (folders, then the boards outside any folder), so switching
 * boards doesn't mean going back to the HQ page. It lives in the panel that Minimize (Ctrl+\) collapses to the rail,
 * which gives the space back when someone is working in one board. Refetched when you move between HQ pages and on
 * {@link notifyHqBoardsChanged} — not on every page of the app.
 */
export default function HqBoardTree({ profileId, pathname }: { profileId: string; pathname: string }) {
  const [data, setData] = useState<HqOverview | null>(null)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [changes, setChanges] = useState(0)
  const refetchKey = pathname.startsWith(HQ_PREFIX) ? pathname : null

  useEffect(() => {
    const onChanged = () => setChanges((n) => n + 1)
    window.addEventListener(BOARDS_CHANGED, onChanged)
    return () => window.removeEventListener(BOARDS_CHANGED, onChanged)
  }, [])

  useEffect(() => {
    let cancelled = false
    getHq(profileId)
      .then(({ data }) => !cancelled && setData(data))
      .catch(() => {
        // HQ is team only: for anyone else the panel just lists no boards. A failed refresh keeps the last list.
      })
    return () => {
      cancelled = true
    }
  }, [profileId, refetchKey, changes])

  if (!data) return null

  const loose = data.boards.filter((b) => !b.folderId || !data.folders.some((f) => f.id === b.folderId))

  function toggle(folderId: string) {
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }

  return (
    <div className="flex flex-col gap-0.5" role="group" aria-label="Boards">
      <span className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">Boards</span>
      {data.boards.length === 0 && <p className="px-2.5 text-xs text-muted-foreground">No boards yet.</p>}
      {data.folders.map((folder) => {
        const boards = data.boards.filter((b) => b.folderId === folder.id)
        const open = !closed.has(folder.id)
        return (
          <div key={folder.id} className="flex flex-col gap-0.5">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggle(folder.id)}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
              <span className="flex-1 truncate">{folder.name}</span>
              <span className="tabular-nums">{boards.length}</span>
            </button>
            {open &&
              (boards.length === 0 ? (
                <span className="py-1 pl-8 text-[11px] text-muted-foreground">Empty</span>
              ) : (
                boards.map((board) => <BoardLink key={board.id} board={board} pathname={pathname} nested />)
              ))}
          </div>
        )
      })}
      {loose.map((board) => (
        <BoardLink key={board.id} board={board} pathname={pathname} />
      ))}
    </div>
  )
}

function BoardLink({ board, pathname, nested }: { board: HqBoard; pathname: string; nested?: boolean }) {
  const href = `${HQ_PREFIX}/${encodeURIComponent(board.id)}`
  const active = pathname === href || pathname.startsWith(`${href}/`)
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={board.name}
      className={cn(
        "flex items-center gap-2 rounded-lg py-1.5 pr-2.5 text-sm transition-colors",
        nested ? "pl-7" : "pl-2.5",
        active ? "bg-primary/10 font-medium text-primary-ink" : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <ClipboardList className="size-4 shrink-0" />
      <span className="flex-1 truncate">{board.name}</span>
      <span className="text-[11px] tabular-nums opacity-70">{board.itemCount}</span>
    </Link>
  )
}
