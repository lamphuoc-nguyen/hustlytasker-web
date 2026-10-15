"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { getPayrollPeriodDetail } from "@/lib/api"
import type { PayrollPeriodDetail } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"

export interface PeriodDetailState {
  /** The last detail read for this workspace + period (kept on screen while a reload runs). */
  detail: PayrollPeriodDetail | null
  /** No answer yet for this period. */
  loading: boolean
  /** A reload runs while the last answer stays on screen. */
  refreshing: boolean
  /** English (never the server's text); null when fine. */
  error: string | null
  errorCode: number | null
  /** Bumps each time a new answer for this period is in — a key for what depends on it (e.g. its changes after lock). */
  generation: number
  /** Reads the period again; resolves once the new detail (or the error) is in. */
  reload: () => Promise<void>
}

interface Result {
  key: string
  /** The reload round this answer belongs to. */
  tick: number
  detail: PayrollPeriodDetail | null
  error: string | null
  errorCode: number | null
}

/**
 * The Salary page of one period (`GET …/payroll/periods/{id}`, Profile ADMIN). A late answer for a period that is no
 * longer selected is dropped; a reload keeps the previous figures on screen until the new ones land.
 */
export function usePeriodDetail(workspaceId: string | null, periodId: string | null): PeriodDetailState {
  const key = workspaceId && periodId ? `${workspaceId}:${periodId}` : null
  const [result, setResult] = useState<Result | null>(null)
  const [tick, setTick] = useState(0)
  const waiters = useRef<(() => void)[]>([])

  useEffect(() => {
    if (!key || !workspaceId || !periodId) return
    let cancelled = false
    const asked = tick
    getPayrollPeriodDetail(workspaceId, periodId)
      .then(
        ({ data }) => {
          if (!cancelled) setResult({ key, tick: asked, detail: data, error: null, errorCode: null })
        },
        (err: unknown) => {
          if (cancelled) return
          setResult((prev) => ({
            key,
            tick: asked,
            // A failed reload of the same period keeps its figures on screen; another period's never show.
            detail: apiErrorCode(err) === 1615 || apiErrorCode(err) === 1103 ? null : prev?.key === key ? prev.detail : null,
            error: apiErrorMessage(err, "Couldn't load this period's payroll."),
            errorCode: apiErrorCode(err) ?? null,
          }))
        }
      )
      .finally(() => {
        if (cancelled) return
        const done = waiters.current
        waiters.current = []
        done.forEach((resolve) => resolve())
      })
    return () => {
      cancelled = true
    }
  }, [key, workspaceId, periodId, tick])

  const reload = useCallback(() => {
    if (!key) return Promise.resolve()
    return new Promise<void>((resolve) => {
      waiters.current.push(resolve)
      setTick((t) => t + 1)
    })
  }, [key])

  const current = result && result.key === key ? result : null
  return {
    detail: current?.detail ?? null,
    loading: key !== null && current === null,
    refreshing: current !== null && current.tick !== tick,
    error: current?.error ?? null,
    errorCode: current?.errorCode ?? null,
    generation: current?.tick ?? -1,
    reload,
  }
}
