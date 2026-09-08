"use client"

import { useState } from "react"
import { Check, CreditCard, Gift, HardDrive, Lock, Minus, Plus, UserPlus, Users } from "lucide-react"

import { VND_FORMATTER } from "@/lib/format-money"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { RainbowButton } from "@/components/modern-ui/rainbow-button"
import { BorderBeam } from "@/components/modern-ui/border-beam"
import { currentUsage, pricingPlans, type BillingCycle } from "@/lib/mock/billing"

// Same 5-stop rainbow recipe as RainbowButton's glow (see
// components/modern-ui/rainbow-button.tsx and the --color-1..5 tokens in
// globals.css) — shared so the popular plan's two BorderBeams below (and
// the button next to them) all pull from the exact same palette.
const RAINBOW_BORDER_GRADIENT =
  "linear-gradient(90deg, hsl(var(--color-1)), hsl(var(--color-5)), hsl(var(--color-3)), hsl(var(--color-4)), hsl(var(--color-2)))"

// Hoisted (not an inline object literal) so it's referentially stable across
// renders — BorderBeam is memoized, and a fresh `style` object every render
// would defeat that.
const RAINBOW_BEAM_STYLE = { backgroundImage: RAINBOW_BORDER_GRADIENT }

function formatBytes(bytes: number) {
  if (bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / 1024 ** i).toFixed(1)} ${units[i]}`
}

export default function BillingView() {
  const [cycle, setCycle] = useState<BillingCycle>("monthly")
  const [extraSeats, setExtraSeats] = useState(0)
  const [code, setCode] = useState("")

  const seatPct = Math.min(100, (currentUsage.seatsUsed / currentUsage.seatsLimit) * 100)
  const storagePct = Math.min(
    100,
    (currentUsage.storageUsedBytes / (currentUsage.storageLimitGb * 1024 ** 3)) * 100
  )

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-3xl font-bold text-foreground">Plans & Billing</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your organization&apos;s Velox plan — pay via bank transfer through SePay or redeem a code.
        </p>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Lock className="size-5" />
            </span>
            <div>
              <p className="font-semibold text-foreground">{currentUsage.planName}</p>
              <p className="text-sm text-muted-foreground">
                Choose a plan below or enter a trial code
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="rounded-full px-2.5 py-1">
            {currentUsage.planName}
          </Badge>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Users className="size-3.5" />
              Seats used
            </div>
            <p className="mt-1.5 text-xl font-bold text-foreground">
              {currentUsage.seatsUsed}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {currentUsage.seatsLimit}
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${seatPct}%` }} />
            </div>
          </div>

          <div className="rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <HardDrive className="size-3.5" />
              Storage
            </div>
            <p className="mt-1.5 text-xl font-bold text-foreground">
              {formatBytes(currentUsage.storageUsedBytes)}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                / {currentUsage.storageLimitGb} GB
              </span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${storagePct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Based on visible files — trash isn&apos;t counted.
            </p>
          </div>

          <div className="rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Gift className="size-3.5" />
              Redeem code
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VLX-XXXX-XXXX-XXXX"
                className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <Button size="sm" disabled={!code.trim()}>
                Redeem
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Trial or gift code — no zeros or capital I.
            </p>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-foreground">Choose a plan</h2>

          <div className="flex items-center gap-2 rounded-full border border-border px-2.5 py-1.5">
            <UserPlus className="size-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Extra seats</span>
            <button
              type="button"
              onClick={() => setExtraSeats((v) => Math.max(0, v - 1))}
              className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:text-foreground"
            >
              <Minus className="size-3" />
            </button>
            <span className="w-4 text-center text-xs font-semibold text-foreground tabular-nums">
              {extraSeats}
            </span>
            <button
              type="button"
              onClick={() => setExtraSeats((v) => v + 1)}
              className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:text-foreground"
            >
              <Plus className="size-3" />
            </button>
          </div>
        </div>

        <SegmentedToggle
          value={cycle}
          onChange={setCycle}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "yearly", label: "Yearly (~20% cheaper)" },
          ]}
        />
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {pricingPlans.map((plan) => {
          const price = cycle === "monthly" ? plan.monthlyPriceVnd : plan.yearlyMonthlyPriceVnd

          return (
            <Card key={plan.id} className="relative flex flex-col gap-5 p-6">
              {plan.popular && (
                <span
                  className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-full px-3.5 py-1 text-xs font-bold tracking-wide text-white uppercase shadow-md"
                  style={{ backgroundImage: RAINBOW_BORDER_GRADIENT }}
                >
                  Popular
                </span>
              )}

              <div>
                <p className="text-sm font-medium text-muted-foreground">{plan.name}</p>
                <p className="mt-2 text-3xl font-bold text-foreground">
                  {VND_FORMATTER.format(price)} đ
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </p>
                {cycle === "yearly" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Billed {VND_FORMATTER.format(price * 12)} đ/year
                  </p>
                )}
                <p className="mt-3 text-sm font-semibold text-foreground">{plan.tagline}</p>
              </div>

              {plan.popular ? (
                <RainbowButton size="lg" className="w-full">
                  <CreditCard className="size-5" />
                  Choose this plan
                </RainbowButton>
              ) : (
                <Button variant="outline" className="w-full">
                  <CreditCard className="size-4" />
                  Choose this plan
                </Button>
              )}

              <div className="flex flex-col gap-2 border-t border-border pt-5">
                {plan.features.map((feature) => (
                  <div key={feature} className="flex items-start gap-2 text-sm text-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                    <span>{feature}</span>
                  </div>
                ))}
                {plan.extraFeatureCount > 0 && (
                  <p className="pl-6 text-xs text-muted-foreground">
                    + {plan.extraFeatureCount} more features
                  </p>
                )}
              </div>

              {plan.popular && (
                <>
                  {/*
                    Two beams chasing in opposite directions, half a cycle
                    apart, instead of one — a single thin 8s beam read as too
                    quiet against a whole card. Thicker (borderWidth) and
                    bigger (size) so more of each edge is lit at once, and
                    faster (duration) so the motion itself catches the eye.
                  */}
                  <BorderBeam
                    duration={5}
                    size={200}
                    borderWidth={2}
                    style={RAINBOW_BEAM_STYLE}
                  />
                  <BorderBeam
                    duration={5}
                    delay={2.5}
                    size={200}
                    borderWidth={2}
                    reverse
                    style={RAINBOW_BEAM_STYLE}
                  />
                </>
              )}
            </Card>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Mid-cycle upgrades: the remaining days on your old plan are prorated into the new plan
        (rounded in your favor). Need more seats or an Enterprise plan?{" "}
        <a href="mailto:support@hustlytasker.xyz" className="text-amber-500 hover:underline">
          Contact support@hustlytasker.xyz
        </a>
      </p>
    </div>
  )
}
