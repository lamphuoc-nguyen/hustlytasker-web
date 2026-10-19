"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

import { previewInvoice } from "@/lib/api"
import type { CreateInvoiceRequest, InvoicePreviewResponse } from "@/lib/api"

/**
 * The server's figures for the sheet (UX-SPEC §8.2): the exact create body goes to `invoice-preview` 400 ms after the
 * last change. Each answer is tagged with the body's signature; one for a body that is no longer on screen is ignored.
 * `flush()` asks right away (Create waits on it) and `retry()` asks again after an error.
 */

export const PREVIEW_DEBOUNCE_MS = 400

export type PreviewStatus = "idle" | "pending" | "fresh" | "error" | "stale"

export type PreviewResult =
  | { ok: true; signature: string; data: InvoicePreviewResponse }
  | { ok: false; signature: string; error: unknown }

interface PreviewState {
  signature: string
  status: "fresh" | "error" | "stale"
  data: InvoicePreviewResponse | null
  error: unknown
}

export function useInvoicePreview({
  workspaceId,
  body,
  signature,
  onError,
  onData,
}: {
  workspaceId: string
  /** null = nothing to check (no lines, no bank details, a field to fix). */
  body: CreateInvoiceRequest | null
  signature: string | null
  /** True when the error was handled as a stale task list (the lines change, so a new preview follows). */
  onError: (err: unknown) => boolean
  /** A fresh answer for the body on screen arrived. */
  onData?: (data: InvoicePreviewResponse) => void
}) {
  const [state, setState] = useState<PreviewState | null>(null)
  // The last good answer, kept while the next one is on its way (the agency name, the period the invoice bills).
  const [lastData, setLastData] = useState<InvoicePreviewResponse | null>(null)
  const latest = useRef({ body, signature, state, onError, onData })
  useLayoutEffect(() => {
    latest.current = { body, signature, state, onError, onData }
  })
  const inflight = useRef<{ signature: string; promise: Promise<PreviewResult> } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const run = useCallback(
    (sig: string, payload: CreateInvoiceRequest): Promise<PreviewResult> => {
      const promise: Promise<PreviewResult> = previewInvoice(workspaceId, payload).then(
        ({ data }) => {
          if (latest.current.signature === sig) {
            setState({ signature: sig, status: "fresh", data, error: null })
            setLastData(data)
            latest.current.onData?.(data)
          }
          return { ok: true as const, signature: sig, data }
        },
        (error: unknown) => {
          if (latest.current.signature === sig) {
            const stale = latest.current.onError(error)
            setState({ signature: sig, status: stale ? "stale" : "error", data: null, error })
          }
          return { ok: false as const, signature: sig, error }
        },
      )
      inflight.current = { signature: sig, promise }
      void promise.finally(() => {
        if (inflight.current?.promise === promise) inflight.current = null
      })
      return promise
    },
    [workspaceId],
  )

  useEffect(() => {
    if (!signature || !body) return
    const current = latest.current.state
    if (current?.signature === signature && current.status !== "stale") return
    if (inflight.current?.signature === signature) return
    const handle = setTimeout(() => {
      timer.current = null
      void run(signature, body)
    }, PREVIEW_DEBOUNCE_MS)
    timer.current = handle
    return () => {
      clearTimeout(handle)
      if (timer.current === handle) timer.current = null
    }
  }, [signature, body, run])

  /** The answer for the body on screen now: the fresh one, the one in flight, or a new request without the debounce. */
  const flush = useCallback(async (): Promise<PreviewResult | null> => {
    const { signature: sig, body: payload, state: current } = latest.current
    if (!sig || !payload) return null
    if (current?.signature === sig && current.status === "fresh" && current.data) {
      return { ok: true, signature: sig, data: current.data }
    }
    if (inflight.current?.signature === sig) return inflight.current.promise
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    return run(sig, payload)
  }, [run])

  const retry = useCallback(() => {
    const { signature: sig, body: payload } = latest.current
    if (sig && payload) void run(sig, payload)
  }, [run])

  const own = signature !== null && state?.signature === signature ? state : null
  const status: PreviewStatus = !signature || !body ? "idle" : own ? own.status : "pending"
  return {
    status,
    /** The answer for the body on screen, once it is fresh. */
    data: own?.status === "fresh" ? own.data : null,
    error: own?.status === "error" ? own.error : null,
    lastData,
    flush,
    retry,
  }
}

export type InvoicePreviewControls = ReturnType<typeof useInvoicePreview>
