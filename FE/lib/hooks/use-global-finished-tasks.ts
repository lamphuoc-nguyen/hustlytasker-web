"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { TaskListItemResponse, TaskMediaSummaryResponse } from "@/lib/api"
import { getProfileTasks } from "@/lib/api/profile-tasks"
import { readTaskExtras } from "@/lib/hooks/use-workspace-global-data"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"

/** One page of the toggle's rows, and all that a search reads. */
export const FINISHED_PAGE_SIZE = 100
const SEARCH_DELAY_MS = 300

interface FinishedRows {
  tasks: TaskListItemResponse[]
  total: number
  hasMore: boolean
  media: Record<string, TaskMediaSummaryResponse>
  unread: Record<string, number>
}

interface FinishedState {
  profileId: string
  count: number | null
  listed: FinishedRows | null
  listFailed: boolean
  found: FinishedRows | null
  /** The search text `found` answers. Its rows stay on screen while the next text is read. */
  foundFor: string
  searchFailed: boolean
}

const merged = (profileId: string, changes: Partial<FinishedState>) => (previous: FinishedState | null): FinishedState => ({
  ...(previous?.profileId === profileId ? previous
    : { profileId, count: null, listed: null, listFailed: false, found: null, foundFor: "", searchFailed: false }),
  ...changes,
})

/** Pages `from` up to `to`, last changed first, with what their rows show. `null` once the answer is no longer wanted. */
async function readFinished(profileId: string, from: number, to: number, isCurrent: () => boolean, q?: string): Promise<FinishedRows | null> {
  const rows = new Map<string, TaskListItemResponse>()
  let total = 0
  let hasMore = false
  for (let page = from; page < to; page++) {
    const { data } = await getProfileTasks(profileId, { finished: true, q, sort: "updatedAt,desc", page, size: FINISHED_PAGE_SIZE })
    if (!isCurrent()) return null
    for (const task of data.content) rows.set(task.id, task)
    total = data.totalElements
    hasMore = !data.last
    if (data.last) break
  }
  const tasks = [...rows.values()]
  const extras = await readTaskExtras(tasks, isCurrent)
  return isCurrent() ? { tasks, total, hasMore, ...extras } : null
}

/**
 * Global View reads open tasks only (useWorkspaceGlobalData), and this hook is the way to the finished ones: their count
 * for the toggle, their rows page by page while `enabled`, and the first matches for `search` whether or not it is, so a
 * search still finds an old task. Pass no `profileId` where every task is already loaded.
 */
export function useGlobalFinishedTasks(profileId: string | null, { enabled, search }: { enabled: boolean; search: string }) {
  const term = search.trim()
  const [state, setState] = useState<FinishedState | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const active = useRef(profileId)
  const wanted = useRef({ enabled, term })
  const pages = useRef(1)
  const loadingMoreNow = useRef(false)
  const countRead = useRef(0)
  const listRead = useRef(0)
  const searchRead = useRef(0)
  const readCount = useCallback(async () => {
    if (!profileId) return
    const request = ++countRead.current
    try {
      const { data } = await getProfileTasks(profileId, { finished: true, size: 1 })
      if (request === countRead.current && active.current === profileId) setState(merged(profileId, { count: data.totalElements }))
    } catch { /* The toggle shows no number until a read answers. */ }
  }, [profileId])
  const readList = useCallback(async () => {
    if (!profileId) return
    const request = ++listRead.current
    const current = () => request === listRead.current && active.current === profileId
    try {
      const listed = await readFinished(profileId, 0, pages.current, current)
      if (listed) setState(merged(profileId, { listed, count: listed.total, listFailed: false }))
    } catch {
      if (current()) setState(merged(profileId, { listFailed: true }))
    } finally { if (current()) setLoadingMore(false) }
  }, [profileId])
  const readSearch = useCallback(async (text: string) => {
    if (!profileId) return
    const request = ++searchRead.current
    const current = () => request === searchRead.current && active.current === profileId
    try {
      const found = await readFinished(profileId, 0, 1, current, text)
      if (found) setState(merged(profileId, { found, foundFor: text, searchFailed: false }))
    } catch {
      if (current()) setState(merged(profileId, { searchFailed: true }))
    }
  }, [profileId])
  /** Reads again what is loaded, nothing more: a toggle that is off costs one count. */
  const reload = useCallback(async () => {
    const { enabled: listing, term: searching } = wanted.current
    await Promise.all([listing ? readList() : readCount(), searching ? readSearch(searching) : undefined])
  }, [readCount, readList, readSearch])
  const loadMore = useCallback(async () => {
    if (!profileId || loadingMoreNow.current) return
    // `pages` moves first: a reload that overtakes this read reads this page too, so the click is not lost.
    const page = pages.current++
    const request = ++listRead.current
    const current = () => request === listRead.current && active.current === profileId
    loadingMoreNow.current = true
    setLoadingMore(true)
    try {
      const more = await readFinished(profileId, page, page + 1, current)
      if (more) setState(previous => {
        const listed = previous?.profileId === profileId ? previous.listed : null
        const seen = new Set(listed?.tasks.map(task => task.id))
        return merged(profileId, { count: more.total, listFailed: false, listed: { ...more,
          tasks: [...(listed?.tasks ?? []), ...more.tasks.filter(task => !seen.has(task.id))],
          media: { ...listed?.media, ...more.media }, unread: { ...listed?.unread, ...more.unread } } })(previous)
      })
    } catch {
      if (current()) {
        pages.current = page
        setState(merged(profileId, { listFailed: true }))
      }
    } finally {
      loadingMoreNow.current = false
      if (current()) setLoadingMore(false)
    }
  }, [profileId])

  useEffect(() => { wanted.current = { enabled, term } }, [enabled, term])
  useEffect(() => {
    active.current = profileId
    pages.current = 1
    let reading = false
    // As with the open tasks, a read that outlasts the minute is left to finish.
    const refresh = () => {
      if (reading) return
      reading = true
      void reload().finally(() => { reading = false })
    }
    const changed = () => { void reload() }
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 60_000)
    window.addEventListener("focus", refresh)
    window.addEventListener(TASKS_CHANGED_EVENT, changed)
    return () => {
      active.current = null
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      window.removeEventListener(TASKS_CHANGED_EVENT, changed)
    }
  }, [profileId, reload])
  useEffect(() => { queueMicrotask(() => { void readCount() }) }, [readCount])
  useEffect(() => { if (enabled) queueMicrotask(() => { void readList() }) }, [enabled, readList])
  useEffect(() => {
    if (!term) return
    const timer = window.setTimeout(() => { void readSearch(term) }, SEARCH_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      searchRead.current += 1
    }
  }, [term, readSearch])

  const current = state?.profileId === profileId ? state : null
  const listed = enabled ? current?.listed ?? null : null
  const found = term ? current?.found ?? null : null
  const tasks = useMemo(() => [...new Map([...(listed?.tasks ?? []), ...(found?.tasks ?? [])].map(task => [task.id, task])).values()], [listed, found])
  const media = useMemo(() => ({ ...listed?.media, ...found?.media }), [listed, found])
  const unread = useMemo(() => ({ ...listed?.unread, ...found?.unread }), [listed, found])
  return {
    /** Every finished task in the agency; `null` until known. */
    count: current?.count ?? null,
    tasks, media, unread,
    /** How many rows the toggle has loaded, and whether more pages follow. */
    listedCount: listed?.tasks.length ?? 0,
    hasMore: listed?.hasMore ?? false,
    loading: Boolean(profileId) && enabled && !listed && !current?.listFailed,
    loadingMore,
    /** How many finished tasks match `search`, once its own answer is in. Only the first page of them are rows. */
    matchCount: found && current?.foundFor === term ? found.total : null,
    failed: Boolean(enabled && current?.listFailed) || Boolean(term && current?.searchFailed),
    loadMore, reload,
  }
}
