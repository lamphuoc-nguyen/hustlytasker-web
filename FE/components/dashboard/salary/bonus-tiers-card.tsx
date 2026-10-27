"use client"

import { useEffect, useId, useState } from "react"
import { Plus, RotateCcw, Trash2 } from "lucide-react"

import { getBonusConfig, updateBonusConfig } from "@/lib/api"
import type { BonusConfigResponse, BonusTier } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"

/** The server's limit when it doesn't say (contract §1.8). */
const DEFAULT_MAX_TIERS = 10

interface DraftTier {
  rank: number
  enabled: boolean
  /** As typed. */
  percent: string
}

function toDraft(tiers: readonly BonusTier[]): DraftTier[] {
  return [...tiers].sort((a, b) => a.rank - b.rank).map((t) => ({ rank: t.rank, enabled: t.enabled, percent: String(t.percent) }))
}

/** 0..100 with up to 2 decimals ("2.5", "10"); null when not a valid percent. */
export function parsePercent(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".")
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null
  const value = Number(cleaned)
  return value >= 0 && value <= 100 ? value : null
}

/** The lowest rank 1..max not used yet; null when every rank is taken. */
function nextRank(tiers: readonly DraftTier[], max: number): number | null {
  const used = new Set(tiers.map((t) => t.rank))
  for (let rank = 1; rank <= max; rank++) if (!used.has(rank)) return rank
  return null
}

/**
 * Bonus tiers (plan §2.4): up to 10 top-N tiers, each on or off with its own percent. When a period's bonuses are
 * calculated, editors are ranked by base pay (then task count) and the n-th one gets tier n's percent of their base.
 *
 * <p>QA S5 (BUG-S5-011): "their base" is the pay of the completed TASKS the Lock snapshots (`PayrollBonusServiceImpl`
 * builds `MonthlyRank.baseVnd` from `findPayrollSnapshotRows` alone), while the Base column of the period table is that
 * plus the period's adjustments. With a +150.000 đ adjustment on a 1.000.000 đ task pay, a 10% tier paid 100.000 đ and
 * the card appeared to promise 115.000 đ. The amounts are right; the sentence was ambiguous, so it now names the figure.
 * The tiers belong to the team, so every workspace of it shares them; a change applies to the next calculation.
 */
export default function BonusTiersCard({ profileId, canEdit }: { profileId: string; canEdit: boolean }) {
  const [config, setConfig] = useState<BonusConfigResponse | null>(null)
  const [draft, setDraft] = useState<DraftTier[] | null>(null)
  const [loadError, setLoadError] = useState<{ key: string; message: string } | null>(null)
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)
  const ids = useId()
  const requestKey = `${profileId}:${retry}`

  useEffect(() => {
    let cancelled = false
    getBonusConfig(profileId)
      .then(({ data }) => {
        if (cancelled) return
        setConfig(data)
        setDraft(toDraft(data.tiers ?? []))
        setLoadError(null)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError({ key: requestKey, message: apiErrorMessage(err, "Couldn't load the bonus tiers.") })
        }
      })
    return () => {
      cancelled = true
    }
  }, [profileId, requestKey])

  const max = config?.maxTiers || DEFAULT_MAX_TIERS
  const invalid = new Set((draft ?? []).filter((t) => parsePercent(t.percent) === null).map((t) => t.rank))
  const loading = draft === null && !(loadError && loadError.key === requestKey)

  function update(rank: number, change: Partial<DraftTier>) {
    setTouched(true)
    setError(null)
    setDraft((prev) => (prev ? prev.map((t) => (t.rank === rank ? { ...t, ...change } : t)) : prev))
  }

  function addTier() {
    if (!draft) return
    const rank = nextRank(draft, max)
    if (rank === null) return
    setTouched(true)
    setDraft([...draft, { rank, enabled: true, percent: "0" }].sort((a, b) => a.rank - b.rank))
  }

  function removeTier(rank: number) {
    setTouched(true)
    setDraft((prev) => (prev ? prev.filter((t) => t.rank !== rank) : prev))
  }

  async function save() {
    if (!draft || invalid.size > 0) {
      setError("Each percent must be a number from 0 to 100.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const tiers: BonusTier[] = draft.map((t) => ({ rank: t.rank, enabled: t.enabled, percent: parsePercent(t.percent) ?? 0 }))
      const { data } = await updateBonusConfig(profileId, { tiers })
      setConfig(data)
      setDraft(toDraft(data.tiers ?? []))
      setTouched(false)
      toast.add({ type: "success", title: "Bonus tiers saved", description: "They apply the next time bonuses are calculated." })
    } catch (err) {
      setError(payrollErrorMessage(err, "bonusTiers", "Couldn't save the bonus tiers. Please try again."))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="flex items-center gap-1.5 border-b border-border px-5 py-3">
        <h2 className="text-sm font-semibold text-foreground">Bonus tiers</h2>
        <HelpTip
          topic="Bonus tiers"
          content="When bonuses are calculated, editors are ranked by their completed task pay in the period. Rank 1 gets its tier's percent of that task pay, rank 2 the next, and so on — adjustments are paid in full but are not part of it. Shared by every folder of the agency."
        />
      </div>

      {loading ? (
        <div className="flex flex-col gap-2 px-5 py-4" aria-busy="true" aria-label="Loading bonus tiers">
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-2/3" />
        </div>
      ) : draft === null ? (
        <div className="flex flex-col items-start gap-2 px-5 py-4" role="alert">
          <p className="text-sm text-destructive">{loadError?.message ?? "Couldn't load the bonus tiers."}</p>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRetry((r) => r + 1)}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      ) : (
        <>
          {draft.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">No bonus tiers: nobody gets a bonus.</p>
          ) : (
            <ul className="flex flex-col">
              {draft.map((tier) => {
                const percentId = `${ids}-percent-${tier.rank}`
                const bad = touched && invalid.has(tier.rank)
                return (
                  <li key={tier.rank} className="flex items-center gap-3 border-t border-border px-5 py-2.5 first:border-t-0">
                    <Switch
                      checked={tier.enabled}
                      onCheckedChange={(checked) => update(tier.rank, { enabled: checked })}
                      disabled={!canEdit || saving}
                      aria-label={`Rank ${tier.rank} bonus on`}
                    />
                    <label htmlFor={percentId} className="min-w-14 text-sm font-medium text-foreground">
                      Rank {tier.rank}
                    </label>
                    <div className="ml-auto flex items-center gap-1.5">
                      <input
                        id={percentId}
                        inputMode="decimal"
                        value={tier.percent}
                        onChange={(e) => update(tier.rank, { percent: e.target.value })}
                        disabled={!canEdit || saving || !tier.enabled}
                        aria-invalid={bad ? true : undefined}
                        aria-describedby={`${ids}-percent-unit`}
                        className="h-8 w-16 rounded-lg border border-border bg-background px-2 text-right text-sm tabular-nums text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive"
                      />
                      <span className="text-sm text-muted-foreground" aria-hidden="true">
                        %
                      </span>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove rank ${tier.rank}`}
                          onClick={() => removeTier(tier.rank)}
                          disabled={saving}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <span id={`${ids}-percent-unit`} className="sr-only">
            Percent of the editor&apos;s completed task pay, 0 to 100.
          </span>
          {error && <FormAlert variant="error" className="mx-5 mb-3 w-auto">{error}</FormAlert>}
          {canEdit ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={addTier}
                disabled={saving || nextRank(draft, max) === null}
              >
                <Plus aria-hidden="true" />
                Add tier
              </Button>
              {/* Outline (D12): the Salary page keeps its one lime fill for the period step. */}
              <Button variant="outline" size="sm" onClick={save} disabled={saving || !touched}>
                {saving ? "Saving..." : "Save tiers"}
              </Button>
            </div>
          ) : (
            <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
              Only the agency&apos;s Owner or Admins can change bonus tiers.
            </p>
          )}
          {canEdit && draft.length >= max && (
            <p className="px-5 pb-3 text-xs text-muted-foreground">Up to {max} tiers.</p>
          )}
        </>
      )}
    </Card>
  )
}
