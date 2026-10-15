"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import {
  ApiError,
  PORTAL_PASSPHRASE_INCORRECT,
  PORTAL_PASSPHRASE_REQUIRED,
  getPortalSnapshot,
  storeUnlockToken,
  unlockPortal,
} from "@/lib/api"
import type {
  PortalAccess,
  PortalAppearance,
  PortalBrand,
  PortalInvoice,
  PortalPeriod,
  PortalSnapshotResponse,
  PortalTask,
  PortalWorkspace,
} from "@/lib/api"
import { DEFAULT_PORTAL_APPEARANCE } from "@/lib/portal-appearance"
import { portalErrorMessage } from "@/lib/portal-errors"

/** Every link before VX-D28 could comment and approve — and an older API build sends no `access`. */
const FULL_ACCESS: PortalAccess = { canComment: true, canApprove: true }

/**
 * Round B (breaking): `workspaces` is the new-request picker and `periods` the payroll periods named by the tasks and
 * invoices. An API build older than `workspaces` sent the workspaces as `periods` — read that the old way.
 */
export function portalLists(data: Pick<PortalSnapshotResponse, "periods" | "workspaces">): {
  periods: PortalPeriod[]
  workspaces: PortalWorkspace[]
} {
  if (data.workspaces === undefined) {
    return { periods: [], workspaces: (data.periods ?? []).map(({ id, name }) => ({ id, name })) }
  }
  return { periods: data.periods ?? [], workspaces: data.workspaces ?? [] }
}

/** The payroll period name of a task or invoice (`periods` of the snapshot); null when it has none or it's unknown. */
export function portalPeriodName(periods: readonly PortalPeriod[], periodId: string | null | undefined): string | null {
  if (!periodId) return null
  return periods.find((p) => p.id === periodId)?.name ?? null
}

/**
 * Why the portal has one snapshot for the whole section rather than a fetch
 * per page: `GET /portal/share/{token}` returns tasks *and* invoices in a
 * single call by design, and every share-link read is counted and rate limited
 * on the backend. Fetching it once in the layout and reading it from context
 * keeps navigating between Action Tray / Billing / Correspondence free.
 */
interface PortalContextValue {
  token: string
  tasks: PortalTask[]
  invoices: PortalInvoice[]
  /** Workspaces a new request can be filed under, newest first (round B: the snapshot's `workspaces`). */
  workspaces: PortalWorkspace[]
  /** Round B: the payroll periods named by `tasks` / `invoices` — labels only (`portalPeriodName`). */
  periods: PortalPeriod[]
  /** The link's client plus its sub-clients — the brands a request can be for. */
  brands: PortalBrand[]
  /**
   * False when the team switched "Receive requests" off for the link's own
   * client — the backend then rejects every request under this link, so the
   * portal disables "New request" rather than failing on send.
   */
  acceptsRequests: boolean
  /** How the agency set the portal to look — defaults until (and unless) the snapshot says otherwise. */
  appearance: PortalAppearance
  /** VX-D28 — what this link may do (Viewer / Commenter / Approver); the server refuses the rest anyway. */
  access: PortalAccess
  loading: boolean
  /** Set when the link itself is unusable — expired, revoked, or never existed. */
  unavailable: boolean
  /** The link is passphrase-protected and hasn't been unlocked in this tab. */
  locked: boolean
  /** Non-null after a failed unlock attempt. */
  unlockError: string | null
  unlocking: boolean
  unlock: (passphrase: string) => Promise<boolean>
  /** Re-reads the snapshot — call after an approve / request-changes. */
  refresh: () => void
}

const PortalContext = createContext<PortalContextValue | null>(null)

export function PortalProvider({
  token,
  children,
}: {
  token: string
  children: React.ReactNode
}) {
  const [tasks, setTasks] = useState<PortalTask[]>([])
  const [invoices, setInvoices] = useState<PortalInvoice[]>([])
  const [periods, setPeriods] = useState<PortalPeriod[]>([])
  const [workspaces, setWorkspaces] = useState<PortalWorkspace[]>([])
  const [brands, setBrands] = useState<PortalBrand[]>([])
  const [appearance, setAppearance] = useState<PortalAppearance>(DEFAULT_PORTAL_APPEARANCE)
  const [access, setAccess] = useState<PortalAccess>(FULL_ACCESS)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [locked, setLocked] = useState(false)
  const [unlocking, setUnlocking] = useState(false)
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const { data } = await getPortalSnapshot(token)
        if (cancelled) return
        setTasks(data.tasks ?? [])
        setInvoices(data.invoices ?? [])
        const lists = portalLists(data)
        setPeriods(lists.periods)
        setWorkspaces(lists.workspaces)
        setBrands(data.brands ?? [])
        setAppearance(data.appearance ?? DEFAULT_PORTAL_APPEARANCE)
        setAccess(data.access ?? FULL_ACCESS)
        setLocked(false)
        setUnavailable(false)
      } catch (err) {
        if (cancelled) return
        const code = err instanceof ApiError ? err.code : undefined
        if (code === PORTAL_PASSPHRASE_REQUIRED) {
          // A stored unlock token that no longer works lands here too, so drop
          // it rather than sending a dead credential on every later request.
          storeUnlockToken(token, null)
          setLocked(true)
        } else {
          // Every other token failure is deliberately indistinguishable —
          // expired, revoked, mistyped and never-existed are all one 404.
          setUnavailable(true)
        }
        setTasks([])
        setInvoices([])
        setPeriods([])
        setWorkspaces([])
        setBrands([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [token, reloadToken])

  const refresh = useCallback(() => setReloadToken((n) => n + 1), [])

  const unlock = useCallback(
    async (passphrase: string) => {
      setUnlocking(true)
      setUnlockError(null)
      try {
        await unlockPortal(token, passphrase)
        setLocked(false)
        refresh()
        return true
      } catch (err) {
        const code = err instanceof ApiError ? err.code : undefined
        setUnlockError(
          code === PORTAL_PASSPHRASE_INCORRECT
            ? "That password doesn't match this link."
            : // English only — never the server's (Vietnamese) message.
              portalErrorMessage(err, "Couldn't unlock this link. Please try again."),
        )
        return false
      } finally {
        setUnlocking(false)
      }
    },
    [token, refresh],
  )

  // Only the link's own client decides this: the backend blocks every brand when it's off, while a single
  // switched-off sub-brand just drops out of the wizard's picker.
  const acceptsRequests = brands.find((b) => b.parentId == null)?.acceptsRequests !== false

  const value = useMemo<PortalContextValue>(
    () => ({
      token,
      tasks,
      invoices,
      workspaces,
      periods,
      brands,
      acceptsRequests,
      appearance,
      access,
      loading,
      unavailable,
      locked,
      unlockError,
      unlocking,
      unlock,
      refresh,
    }),
    [
      token,
      tasks,
      invoices,
      workspaces,
      periods,
      brands,
      acceptsRequests,
      appearance,
      access,
      loading,
      unavailable,
      locked,
      unlockError,
      unlocking,
      unlock,
      refresh,
    ],
  )

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>
}

export function usePortal(): PortalContextValue {
  const context = useContext(PortalContext)
  if (!context) {
    throw new Error("usePortal must be used inside a PortalProvider")
  }
  return context
}
