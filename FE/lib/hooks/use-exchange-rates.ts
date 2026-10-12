"use client"

import { useEffect, useState } from "react"

import { getExchangeRates, type ExchangeRates } from "@/lib/api"

/** The server caches the feed for 30 minutes; the page re-asks at most every 10. */
const FRESH_MS = 10 * 60 * 1000

let cache: { rates: ExchangeRates; at: number } | null = null
let inFlight: Promise<ExchangeRates | null> | null = null

function load(): Promise<ExchangeRates | null> {
  if (cache && Date.now() - cache.at < FRESH_MS) return Promise.resolve(cache.rates)
  if (!inFlight) {
    inFlight = getExchangeRates()
      .then((res) => {
        cache = { rates: res.data, at: Date.now() }
        return res.data
      })
      .catch(() => cache?.rates ?? null)
      .finally(() => {
        inFlight = null
      })
  }
  return inFlight
}

/**
 * VND per unit of each billing currency, from the server — the one source every price on screen converts with (the
 * old hard-coded 26078 in the create-task wizard disagreed with the server's own default). Null while loading or if
 * the rates can't be read.
 */
export function useExchangeRates(enabled = true): ExchangeRates | null {
  const [rates, setRates] = useState<ExchangeRates | null>(cache?.rates ?? null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void load().then((next) => {
      if (alive && next) setRates(next)
    })
    return () => {
      alive = false
    }
  }, [enabled])
  return rates
}

/** VND for one unit of `code`, or null when the table hasn't loaded. */
export function vndPerUnit(rates: ExchangeRates | null, code: string): number | null {
  return rates?.rates.find((r) => r.code === code)?.vnd ?? null
}
