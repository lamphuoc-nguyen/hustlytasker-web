"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import {
  ApiError,
  BILLING_FEATURE_NOT_IN_PLAN,
  PAYROLL_PERIOD_ALL,
  getBillingProfiles,
  getUnbilledTasks,
} from "@/lib/api"
import type { BillingProfileResponse, PayrollPeriodFilter, UnbilledTaskResponse } from "@/lib/api"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"

import { invoiceErrorMessage, invoicePeriodFilter } from "./invoice-errors"

/**
 * What the editor reads from the server besides the preview: the bank details, the payroll periods and the client's
 * unbilled tasks of the chosen period. A list read for another period is never shown or billed as this one.
 */

export interface FinanceLoadError {
  message: string
  notInPlan: boolean
}

export function describeFinanceError(err: unknown, fallback: string): FinanceLoadError {
  return {
    message: invoiceErrorMessage(err, fallback),
    notInPlan: err instanceof ApiError && err.code === BILLING_FEATURE_NOT_IN_PLAN,
  }
}

/** The unbilled list's `periodId`: "all" is the same as sending nothing. */
export function periodQueryParam(filter: PayrollPeriodFilter): PayrollPeriodFilter | undefined {
  return filter === PAYROLL_PERIOD_ALL ? undefined : filter
}

export type TasksLoadReason = "load" | "reload"

interface TasksState {
  list: UnbilledTaskResponse[] | null
  for: PayrollPeriodFilter | null
  error: FinanceLoadError | null
}

export function useInvoiceEditorData({
  workspaceId,
  clientId,
  pickedPeriod,
  onTasksLoaded,
  onProfilesLoaded,
}: {
  workspaceId: string
  clientId: number
  pickedPeriod: string | null
  /** A list arrived for the period on screen (the first read of a period, or a re-read) — `loadedFor` names it. */
  onTasksLoaded: (tasks: UnbilledTaskResponse[], reason: TasksLoadReason, loadedFor: PayrollPeriodFilter) => void
  onProfilesLoaded: (profiles: BillingProfileResponse[]) => void
}) {
  const callbacks = useRef({ onTasksLoaded, onProfilesLoaded })
  useLayoutEffect(() => {
    callbacks.current = { onTasksLoaded, onProfilesLoaded }
  })

  const periods = usePayrollPeriods(workspaceId, { enabled: true })
  const periodFilter = invoicePeriodFilter(pickedPeriod, periods)

  const [profiles, setProfiles] = useState<BillingProfileResponse[] | null>(null)
  const [profilesError, setProfilesError] = useState<FinanceLoadError | null>(null)
  const [profilesNonce, setProfilesNonce] = useState(0)

  useEffect(() => {
    let cancelled = false
    getBillingProfiles(workspaceId)
      .then(({ data }) => {
        if (cancelled) return
        setProfiles(data)
        setProfilesError(null)
        callbacks.current.onProfilesLoaded(data)
      })
      .catch((err) => {
        if (!cancelled) setProfilesError(describeFinanceError(err, "Couldn't load your bank details."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, profilesNonce])

  const [tasks, setTasks] = useState<TasksState>({ list: null, for: null, error: null })
  const [tasksNonce, setTasksNonce] = useState(0)
  const reloadReason = useRef<TasksLoadReason>("load")

  useEffect(() => {
    if (periodFilter === null) return
    let cancelled = false
    const reason = reloadReason.current
    reloadReason.current = "load"
    getUnbilledTasks(workspaceId, clientId, periodQueryParam(periodFilter))
      .then(({ data }) => {
        if (cancelled) return
        setTasks({ list: data, for: periodFilter, error: null })
        callbacks.current.onTasksLoaded(data, reason, periodFilter)
      })
      .catch((err) => {
        if (cancelled) return
        setTasks({ list: null, for: periodFilter, error: describeFinanceError(err, "Couldn't load billable tasks.") })
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, clientId, periodFilter, tasksNonce])

  /** Reads the list again — after the server refused part of the selection (stale codes), or Try again. */
  const reloadTasks = useCallback((reason: TasksLoadReason = "reload") => {
    reloadReason.current = reason
    setTasksNonce((n) => n + 1)
  }, [])

  const reloadProfiles = useCallback(() => {
    setProfilesError(null)
    setProfilesNonce((n) => n + 1)
  }, [])

  const listReady = tasks.list !== null && tasks.for === periodFilter
  // The picker shows once the workspace has a period (none = every task, as before).
  const showPeriodPicker = periods.loaded ? periods.periods.length > 0 : periods.error !== null

  return {
    periods,
    periodFilter,
    showPeriodPicker,
    profiles,
    setProfiles,
    profilesError,
    profilesLoading: profiles === null && profilesError === null,
    reloadProfiles,
    tasks: listReady ? tasks.list : null,
    tasksError: tasks.for === periodFilter ? tasks.error : null,
    tasksLoading: !listReady && !(tasks.for === periodFilter && tasks.error),
    listReady,
    reloadTasks,
  }
}

export type InvoiceEditorData = ReturnType<typeof useInvoiceEditorData>
