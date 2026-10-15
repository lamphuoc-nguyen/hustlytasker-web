"use client"

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"

import { listPayrollPeriods } from "@/lib/api"
import type { PayrollPeriod, PayrollPeriodListResponse } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { openPeriodsOf, reportDefaultPeriodId } from "@/lib/payroll-periods"

/**
 * One shared copy of each workspace's payroll period list (`GET /workspaces/{ws}/payroll/periods`) for every component
 * on the page — the Salary picker, a task's Period field, the bulk bar, the invoice dialog. A list younger than
 * FRESH_MS is reused as is; an older one stays on screen while it is read again. Anything that changes the list
 * (create, rename, delete, lock, unlock, close, moving tasks) calls `refresh()` / `refreshPayrollPeriods(ws)`, and every
 * mounted user of that workspace's list re-renders with the new one.
 */
const FRESH_MS = 30_000

interface Entry {
  data: PayrollPeriodListResponse | null
  error: string | null
  errorCode: number | null
  /** A read is running. */
  fetching: boolean
  /** When `data` was read; 0 = never, or the last read failed. */
  fetchedAt: number
}

const EMPTY: Entry = { data: null, error: null, errorCode: null, fetching: false, fetchedAt: 0 }

const entries = new Map<string, Entry>()
const inFlight = new Map<string, Promise<void>>()
/** The latest read per workspace — an older answer that lands later is dropped. */
const sequence = new Map<string, number>()
const listeners = new Map<string, Set<() => void>>()

function entryOf(workspaceId: string): Entry {
  return entries.get(workspaceId) ?? EMPTY
}

function setEntry(workspaceId: string, next: Entry) {
  entries.set(workspaceId, next)
  listeners.get(workspaceId)?.forEach((listener) => listener())
}

function fetchPeriods(workspaceId: string): Promise<void> {
  const seq = (sequence.get(workspaceId) ?? 0) + 1
  sequence.set(workspaceId, seq)
  setEntry(workspaceId, { ...entryOf(workspaceId), fetching: true })
  const request = listPayrollPeriods(workspaceId)
    .then(
      ({ data }) => {
        if (sequence.get(workspaceId) !== seq) return
        setEntry(workspaceId, {
          data: { ...data, periods: data.periods ?? [] },
          error: null,
          errorCode: null,
          fetching: false,
          fetchedAt: Date.now(),
        })
      },
      (err: unknown) => {
        if (sequence.get(workspaceId) !== seq) return
        // The last good list (if any) stays on screen; the next mount tries again.
        setEntry(workspaceId, {
          ...entryOf(workspaceId),
          error: apiErrorMessage(err, "Couldn't load the payroll periods."),
          errorCode: apiErrorCode(err) ?? null,
          fetching: false,
          fetchedAt: 0,
        })
      },
    )
    .finally(() => {
      if (inFlight.get(workspaceId) === request) inFlight.delete(workspaceId)
    })
  inFlight.set(workspaceId, request)
  return request
}

/** Reads the list unless a fresh copy (or a read already running) is there. */
function ensureFresh(workspaceId: string) {
  if (inFlight.has(workspaceId)) return
  const entry = entryOf(workspaceId)
  if (entry.data && entry.fetchedAt > 0 && Date.now() - entry.fetchedAt < FRESH_MS) return
  void fetchPeriods(workspaceId)
}

/**
 * Reads a workspace's period list again now, for every mounted user of it — after creating, renaming, deleting,
 * locking, unlocking or closing a period, or moving tasks between periods. Resolves once the new list is in.
 */
export function refreshPayrollPeriods(workspaceId: string): Promise<void> {
  return fetchPeriods(workspaceId)
}

/**
 * Puts a period a write just returned (create, rename, lock, unlock, close) into the cached list right away — new
 * ones first, as the newest — so pickers show it before the `refreshPayrollPeriods` that should follow lands. The
 * list-only counts of a known period are kept; `defaultPeriodId` becomes the newest OPEN period again.
 */
export function rememberPayrollPeriod(workspaceId: string, period: PayrollPeriod) {
  const entry = entryOf(workspaceId)
  if (!entry.data) return
  const known = entry.data.periods.find((p) => p.id === period.id)
  const merged: PayrollPeriod = known
    ? {
        ...period,
        taskCount: period.taskCount ?? known.taskCount,
        completedTaskCount: period.completedTaskCount ?? known.completedTaskCount,
        unfinishedTaskCount: period.unfinishedTaskCount ?? known.unfinishedTaskCount,
        payTotalVnd: period.payTotalVnd ?? known.payTotalVnd,
        bonusTotalVnd: period.bonusTotalVnd ?? known.bonusTotalVnd,
      }
    : period
  const periods = known
    ? entry.data.periods.map((p) => (p.id === period.id ? merged : p))
    : [merged, ...entry.data.periods]
  setEntry(workspaceId, {
    ...entry,
    data: { ...entry.data, periods, defaultPeriodId: periods.find((p) => p.status === "OPEN")?.id ?? null },
  })
}

/** Forgets every cached list — on sign-out (another account may open the same workspace next), and between tests. */
export function resetPayrollPeriodsCache() {
  entries.clear()
  inFlight.clear()
  sequence.clear()
  listeners.forEach((set) => set.forEach((listener) => listener()))
}

const NO_PERIODS: PayrollPeriod[] = []

export interface PayrollPeriodsState {
  /** Newest first; [] until loaded, and for a workspace that has no period yet (they are created by hand). */
  periods: PayrollPeriod[]
  /** The OPEN ones, newest first — the only periods that take tasks and adjustments. */
  openPeriods: PayrollPeriod[]
  /** The newest OPEN period = the default of new tasks; null = none open (a new task gets no period). */
  defaultPeriodId: string | null
  /** The reports' default when no `periodId` is sent: newest OPEN, else newest, else null (= whole workspace). */
  reportDefaultPeriodId: string | null
  /** The server's name for the next period ("November 2026"; the current month when there is none). */
  suggestedName: string | null
  /** Tasks without a period (archived excluded) — workspace OWNER/ADMIN only, null for editors. */
  tasksWithoutPeriodCount: number | null
  /** The list has been read at least once for this workspace. */
  loaded: boolean
  /** No answer yet: show a placeholder, never "no periods". */
  loading: boolean
  /** A new read runs while the last list stays on screen. */
  refreshing: boolean
  /** English, for the screen (null when fine). The last good list stays in `periods` after a failed reload. */
  error: string | null
  errorCode: number | null
  /** Read the list again now (every mounted user of this workspace's list updates). */
  refresh: () => Promise<void>
  /** The period with this id, if the list has it. */
  findPeriod: (periodId: string | null | undefined) => PayrollPeriod | undefined
}

/**
 * The payroll periods of `workspaceId`, shared and cached per workspace (see FRESH_MS). Pass `enabled: false` to hold
 * the read (e.g. a closed dialog). Never assume a period exists: `periods` can be empty with `loaded` true.
 */
export function usePayrollPeriods(
  workspaceId: string | null | undefined,
  options: { enabled?: boolean } = {},
): PayrollPeriodsState {
  const enabled = options.enabled ?? true
  const key = workspaceId && enabled ? workspaceId : null

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => {}
      let set = listeners.get(key)
      if (!set) {
        set = new Set()
        listeners.set(key, set)
      }
      set.add(listener)
      return () => {
        set.delete(listener)
        if (set.size === 0) listeners.delete(key)
      }
    },
    [key],
  )
  const entry = useSyncExternalStore(
    subscribe,
    () => (key ? entryOf(key) : EMPTY),
    () => EMPTY,
  )

  useEffect(() => {
    if (key) ensureFresh(key)
  }, [key])

  const refresh = useCallback(() => (key ? fetchPeriods(key) : Promise.resolve()), [key])

  return useMemo(() => {
    const periods = entry.data?.periods ?? NO_PERIODS
    const byId = new Map(periods.map((p) => [p.id, p]))
    return {
      periods,
      openPeriods: openPeriodsOf(periods),
      defaultPeriodId: entry.data?.defaultPeriodId ?? null,
      reportDefaultPeriodId: reportDefaultPeriodId(periods),
      suggestedName: entry.data?.suggestedName ?? null,
      tasksWithoutPeriodCount: entry.data?.tasksWithoutPeriodCount ?? null,
      loaded: entry.data !== null,
      loading: key !== null && entry.data === null && entry.error === null,
      refreshing: entry.fetching && entry.data !== null,
      error: entry.error,
      errorCode: entry.errorCode,
      refresh,
      findPeriod: (periodId) => (periodId ? byId.get(periodId) : undefined),
    }
  }, [entry, key, refresh])
}
