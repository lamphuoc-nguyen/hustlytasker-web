"use client"

import { useState } from "react"
import Link from "next/link"
import { Check } from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import { PUBLIC_PLANS, TRIAL_DAYS, planLimits } from "@/lib/pricing-plans"
import { cn } from "@/lib/utils"

type Interval = "MONTH" | "YEAR"

/** The three plan cards with a monthly / yearly switch. Prices are the Paddle catalog's (lib/pricing-plans). */
export default function PricingPlans() {
  const [interval, setInterval] = useState<Interval>("YEAR")

  return (
    <div>
      <div className="flex justify-center">
        <div role="radiogroup" aria-label="Billing interval" className="inline-flex rounded-full border border-border bg-background p-1">
          {(["MONTH", "YEAR"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={interval === value}
              onClick={() => setInterval(value)}
              className={cn(
                "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
                interval === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value === "MONTH" ? "Monthly" : "Yearly · save ~17%"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {PUBLIC_PLANS.map((plan) => {
          const perMonth = interval === "MONTH" ? plan.monthlyUsd : plan.annualMonthlyUsd
          return (
            <section
              key={plan.code}
              aria-labelledby={`plan-${plan.code}`}
              className={cn(
                "flex flex-col rounded-2xl border bg-card p-6",
                plan.highlighted ? "border-foreground shadow-lg" : "border-border",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 id={`plan-${plan.code}`} className="font-heading text-xl font-bold text-foreground">
                  {plan.label}
                </h3>
                {plan.highlighted && (
                  <span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs font-semibold text-background">
                    Most popular
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{plan.tagline}</p>

              <p className="mt-5 flex items-baseline gap-1">
                <span className="font-heading text-4xl font-bold tracking-tight text-foreground">{formatUsd(perMonth)}</span>
                <span className="text-sm text-muted-foreground">/ month</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {interval === "MONTH"
                  ? "Billed monthly"
                  : `Billed ${formatUsd(plan.annualMonthlyUsd * 12)} once a year`}
                {` · extra seats ${formatUsd(plan.extraSeatUsd)} / seat / month`}
              </p>

              <Link
                href="/signup"
                className={cn(
                  "mt-6 inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors",
                  plan.highlighted
                    ? "bg-foreground text-background hover:bg-foreground/85"
                    : "border border-border text-foreground hover:bg-muted",
                )}
              >
                Start {TRIAL_DAYS}-day free trial
              </Link>

              <ul className="mt-6 space-y-2" role="list">
                {[...planLimits(plan), ...plan.features].map((line) => (
                  <li key={line} className="flex items-start gap-2 text-sm text-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
