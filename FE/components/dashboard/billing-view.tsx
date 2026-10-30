"use client"

import { useEffect, useState } from "react"
import { CreditCard, ExternalLink, FileText, Gift, HardDrive, Minus, Plus, UserPlus, Users } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatUsd } from "@/lib/format-money"
import { formatDateLabel } from "@/lib/format-invitation"
import { apiCodeMessage } from "@/lib/api-error-messages"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import {
  ApiError,
  cancelSubscription,
  changePlan,
  createCheckout,
  getBillingPortalUrl,
  getEntitlements,
  getPlans,
  getSubscription,
  getUsage,
  redeemCode,
  resumeSubscription,
  startTrial,
} from "@/lib/api"
import type {
  BillingInterval,
  EntitlementsResponse,
  PlanCode,
  PlanResponse,
  SubscriptionResponse,
  UsageResponse,
} from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import SubscriptionHistoryCard from "@/components/dashboard/subscription-history-card"
import PlanSharingCard from "@/components/dashboard/plan-sharing-card"
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support"

/** Display names for the plan feature keys the backend seeds (V17). Unknown keys fall back to the key itself. */
const FEATURE_LABELS: Record<string, string> = {
  VELOX: "HustlyTasker folder scanning",
  MARKETPLACE_PUBLISH: "Task marketplace",
  SHARE_LINK_PROTECTION: "Protected review links",
  PAYROLL_FULL: "Full payroll",
  INVOICING: "Client invoicing",
  CLIENT_PORTAL: "Client portal",
  WHITE_LABEL: "White label",
  PAYROLL_EXPORT: "Payroll export",
  FINANCE_SUITE: "Finance suite",
  CLIENT_INTAKE: "Client request intake",
  MCP: "MCP integration",
  VERSION_COMPARE: "Version compare",
  ANALYTICS: "Team analytics & leaderboard",
}

const VIDEO_QUALITY_LABELS: Record<string, string> = {
  HD_1080P: "1080p video",
  UHD_4K: "4K video",
}

/** Same pattern the backend validates (`RedeemCodeRequest`). */
const REDEEM_CODE_PATTERN = /^[A-Za-z2-9]{8,16}$/
const MAX_EXTRA_SEATS = 100
/** The code format, in the "Redeem a code" tip — and still the code field's accessible description. */
const REDEEM_HELP_ID = "billing-redeem-code-help"

function featureLabel(key: string): string {
  return FEATURE_LABELS[key] ?? key.charAt(0) + key.slice(1).toLowerCase().replaceAll("_", " ")
}

/** Decimal units, matching how plan storage is sold ("250 GB", "1 TB"). */
function formatStorage(bytes: number): string {
  const units: [number, string][] = [
    [1e12, "TB"],
    [1e9, "GB"],
    [1e6, "MB"],
    [1e3, "KB"],
  ]
  for (const [size, unit] of units) {
    if (bytes >= size) return `${Number((bytes / size).toFixed(1))} ${unit}`
  }
  return `${bytes} B`
}

function isNavigableUrl(url: string | null | undefined): url is string {
  return Boolean(url && /^https?:\/\//.test(url))
}

function Banner({ tone, children }: { tone: "info" | "warning" | "danger"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-3 text-sm",
        tone === "info" && "border-primary/30 bg-primary/5 text-foreground",
        tone === "warning" && "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        tone === "danger" && "border-destructive/30 bg-destructive/5 text-destructive"
      )}
    >
      {children}
    </div>
  )
}

function UsageTile({
  icon: Icon,
  label,
  used,
  limit,
  format,
}: {
  icon: typeof Users
  label: string
  used: number
  limit: number | null
  format: (value: number) => string
}) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0
  return (
    <div className="rounded-lg border border-border p-3.5">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </div>
      <p className="mt-1.5 text-xl font-bold text-foreground tabular-nums">
        {format(used)}{" "}
        <span className="text-sm font-normal text-muted-foreground">
          / {limit == null ? "Unlimited" : format(limit)}
        </span>
      </p>
      {limit != null && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : "bg-primary")}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
}

/**
 * The profile's real plan, usage and subscription (F17). Payments go through
 * Paddle: checkout redirects to the provider and the subscription activates
 * when its webhook lands. Every change needs the profile OWNER.
 */
export default function BillingView() {
  const {
    profile,
    profiles,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const profileId = profile?.id ?? null
  const isOwner = profile?.role === "OWNER"

  const [data, setData] = useState<{
    profileId: string
    plans: PlanResponse[]
    entitlements: EntitlementsResponse
    usage: UsageResponse
    subscription: SubscriptionResponse | null
    /** When this data was read — "is the paid period still running" is judged against it, not re-read each render. */
    loadedAt: number
  } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [checkoutReturned, setCheckoutReturned] = useState(false)

  const [billingInterval, setBillingInterval] = useState<BillingInterval>("MONTH")
  const [extraSeats, setExtraSeats] = useState(0)
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)

  useEffect(() => {
    if (!profileId) return
    const pid = profileId
    let cancelled = false

    async function load() {
      try {
        const [plansRes, entitlementsRes, usageRes, subscriptionRes] = await Promise.all([
          getPlans(),
          getEntitlements(pid),
          getUsage(pid),
          // Owner-only, and a profile that never subscribed has nothing to return.
          isOwner ? getSubscription(pid).catch(() => null) : Promise.resolve(null),
        ])
        if (cancelled) return
        setData({
          profileId: pid,
          plans: plansRes.data,
          entitlements: entitlementsRes.data,
          usage: usageRes.data,
          subscription: subscriptionRes?.data ?? null,
          loadedAt: Date.now(),
        })
        setLoadError(null)
        // The Paddle checkout page sends the buyer back here with ?checkout=success.
        setCheckoutReturned(new URLSearchParams(window.location.search).get("checkout") === "success")
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof ApiError ? err.message : "Couldn't load billing.")
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [profileId, isOwner, reloadToken])

  const current = data && profile && data.profileId === profile.id ? data : null
  const reload = () => setReloadToken((t) => t + 1)

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key)
    try {
      await action()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Something went wrong",
        // A code with English text (e.g. 1635/1636) shows that; anything else keeps the old fallback.
        description: apiCodeMessage(
          err instanceof ApiError ? err.code : undefined,
          err instanceof ApiError ? err.message : "Please try again.",
        ),
      })
    } finally {
      setBusy(null)
    }
  }

  function choosePlan(plan: PlanResponse) {
    if (!profileId) return
    const pid = profileId
    const payload = { planCode: plan.code, billingInterval, extraSeats }
    // A plan change on a plan that's set to end also takes the cancellation back (API N73) — say so.
    const takesBackCancel = Boolean(current?.subscription?.canceledAt)
    run(`plan:${plan.code}`, async () => {
      if (current?.subscription?.status === "ACTIVE") {
        await changePlan(pid, payload)
        toast.add({
          type: "success",
          title: `Switching to ${plan.label}`,
          description: takesBackCancel
            ? "Your cancellation was taken back, so the plan keeps renewing. Upgrades apply now; downgrades at the end of the billing period."
            : "Upgrades apply now; downgrades take effect at the end of the billing period.",
        })
        reload()
        return
      }
      const { data: checkout } = await createCheckout(pid, payload)
      if (isNavigableUrl(checkout.checkoutUrl)) {
        window.location.assign(checkout.checkoutUrl)
      } else {
        toast.add({
          type: "info",
          title: "Payments aren't connected",
          description: "Billing is running in test mode, so there's no checkout page to open.",
        })
        reload()
      }
    })
  }

  function beginTrial(plan: PlanResponse) {
    if (!profileId) return
    const pid = profileId
    run(`trial:${plan.code}`, async () => {
      await startTrial(pid, { planCode: plan.code, billingInterval })
      toast.add({ type: "success", title: `Your ${plan.label} trial has started` })
      reload()
    })
  }

  function redeem() {
    const trimmed = code.trim()
    if (!profileId || !REDEEM_CODE_PATTERN.test(trimmed)) return
    const pid = profileId
    run("redeem", async () => {
      await redeemCode(pid, trimmed)
      setCode("")
      toast.add({ type: "success", title: "Code redeemed" })
      reload()
    })
  }

  function cancelPlan() {
    if (!profileId) return
    const pid = profileId
    run("cancel", async () => {
      await cancelSubscription(pid)
      setConfirmCancel(false)
      toast.add({
        type: "success",
        title: "Plan canceled",
        description: "You keep access until the end of the current period.",
      })
      reload()
    })
  }

  function resumePlan() {
    if (!profileId) return
    const pid = profileId
    run("resume", async () => {
      await resumeSubscription(pid)
      toast.add({
        type: "success",
        title: "Plan resumed",
        description: "It renews on the same date as before. Nothing is charged now.",
      })
      reload()
    })
  }

  function openPortal() {
    if (!profileId) return
    const pid = profileId
    run("portal", async () => {
      const { data: portal } = await getBillingPortalUrl(pid)
      if (isNavigableUrl(portal.url)) {
        window.open(portal.url, "_blank", "noopener,noreferrer")
      } else {
        toast.add({
          type: "info",
          title: "No payment account yet",
          description: "The payment portal is available after your first checkout.",
        })
      }
    })
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />

  const header = (
    <div className="flex items-center gap-1.5">
      <h1 className="font-heading text-2xl font-semibold text-foreground">Plans & Billing</h1>
      <HelpTip
        topic="Plans & Billing"
        content={`${profile.name}'s plan, usage and payments. Payments are handled securely by Paddle.`}
      />
    </div>
  )

  if (!current) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        {loadError ? (
          <Card className="flex flex-col items-start gap-3 p-5">
            <p className="text-sm text-destructive">{loadError}</p>
            <Button variant="outline" size="sm" onClick={reload}>
              Try again
            </Button>
          </Card>
        ) : (
          <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
            <Spinner className="size-4" />
            Loading…
          </Card>
        )}
      </div>
    )
  }

  const { plans, entitlements: ent, usage, subscription: sub, loadedAt } = current
  const planLabel = (planCode: PlanCode | null) =>
    planCode ? (plans.find((p) => p.code === planCode)?.label ?? planCode) : "No plan"
  const subscriptionLive = Boolean(sub && (sub.status === "ACTIVE" || sub.status === "TRIALING"))
  // Canceled at period end and the paid period still running: the plan works until then and can be resumed (API C5).
  const cancelPendingUntil =
    sub?.canceledAt && sub.currentPeriodEnd && sub.status !== "EXPIRED" && new Date(sub.currentPeriodEnd).getTime() > loadedAt
      ? sub.currentPeriodEnd
      : null

  let summary = "Choose a plan below, start a free trial, or redeem a code."
  if (ent.hasSubscription) {
    if (cancelPendingUntil) {
      summary = `Not renewing — ends ${formatDateLabel(cancelPendingUntil)}.`
    } else if (sub?.canceledAt && sub.currentPeriodEnd) {
      summary = `Canceled — access continues until ${formatDateLabel(sub.currentPeriodEnd)}.`
    } else if (sub?.retainedPlanCode && sub.effectivePlanFrom) {
      summary = `You keep ${planLabel(sub.retainedPlanCode)} until ${formatDateLabel(sub.effectivePlanFrom)}, then switch to ${planLabel(sub.planCode)}.`
    } else if (ent.trialing) {
      summary = ent.daysLeft != null ? `Free trial — ${ent.daysLeft} ${ent.daysLeft === 1 ? "day" : "days"} left.` : "Free trial."
    } else if (ent.effectiveEnd) {
      summary = `Current period ends ${formatDateLabel(ent.effectiveEnd)}.`
    } else {
      summary = ""
    }
  }

  const statusLabel =
    ent.status === "LOCKED"
      ? "Locked"
      : ent.status === "GRACE"
        ? "Payment overdue"
        : ent.trialing
          ? "Trial"
          : ent.hasSubscription
            ? "Active"
            : "No plan"

  return (
    <div className="flex flex-col gap-6">
      {header}

      {checkoutReturned && (
        <Banner tone="info">Thanks! Your plan will update as soon as Paddle confirms the payment.</Banner>
      )}
      {cancelPendingUntil && sub && (
        <Banner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-72">
              Your {planLabel(sub.planCode)} plan is canceled and ends on {formatDateLabel(cancelPendingUntil)}. Until then
              everything works as usual. Resume it to keep the plan — it renews on the same date and nothing is charged now.
            </p>
            <Button size="sm" className="shrink-0" disabled={busy !== null} onClick={resumePlan}>
              {busy === "resume" && <Spinner className="size-3.5" />}
              Resume plan
            </Button>
          </div>
        </Banner>
      )}
      {ent.status === "LOCKED" && (
        <Banner tone="danger">Your plan has lapsed. Paid features are locked until you renew.</Banner>
      )}
      {ent.status === "GRACE" && (
        <Banner tone="warning">
          Your payment is overdue, so the agency is read-only
          {ent.graceEndsAt ? ` — renew before ${formatDateLabel(ent.graceEndsAt)} to avoid a lock` : ""}.
        </Banner>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-ink">
              <CreditCard className="size-5" />
            </span>
            <div>
              <p className="flex items-center gap-2 font-semibold text-foreground">
                {ent.hasSubscription ? planLabel(ent.planCode) : "No plan yet"}
                <Badge variant={ent.status === "ACTIVE" ? "secondary" : "destructive"}>{statusLabel}</Badge>
              </p>
              {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
            </div>
          </div>

          {isOwner && sub && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" disabled={busy !== null} onClick={openPortal}>
                {busy === "portal" ? <Spinner className="size-3.5" /> : <ExternalLink className="size-3.5" />}
                Manage payment
              </Button>
              {subscriptionLive &&
                !sub.canceledAt &&
                (confirmCancel ? (
                  <>
                    <Button variant="ghost" size="sm" disabled={busy === "cancel"} onClick={() => setConfirmCancel(false)}>
                      Keep plan
                    </Button>
                    <Button variant="destructive" size="sm" disabled={busy !== null} onClick={cancelPlan}>
                      {busy === "cancel" && <Spinner className="size-3.5" />}
                      Cancel at period end
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => setConfirmCancel(true)}>
                    Cancel plan
                  </Button>
                ))}
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <UsageTile
            icon={Users}
            label="Seats used"
            used={usage.seatsUsed}
            limit={usage.seatLimit}
            format={(v) => v.toLocaleString()}
          />
          <UsageTile
            icon={HardDrive}
            label="Storage"
            used={usage.storageUsedBytes}
            limit={usage.storageLimitBytes}
            format={formatStorage}
          />
          <UsageTile
            icon={FileText}
            label="Invoices this month"
            used={usage.invoicesThisMonth}
            limit={usage.invoicesPerMonth}
            format={(v) => v.toLocaleString()}
          />
          <UsageTile
            icon={UserPlus}
            label="Portal clients"
            used={usage.portalClients}
            limit={usage.portalClientsLimit}
            format={(v) => v.toLocaleString()}
          />
        </div>

        {!ent.enforced && (
          <p className="mt-3 text-xs text-muted-foreground">
            Plan limits aren&apos;t enforced yet
            {ent.enforcementStart ? ` — enforcement starts ${formatDateLabel(ent.enforcementStart)}` : ""}.
          </p>
        )}
      </Card>

      {isOwner && sub && (
        // Keyed on the subscription's state so an action on this page (cancel, change plan, redeem) re-reads it.
        <SubscriptionHistoryCard
          key={`${sub.status}:${sub.planCode}:${sub.canceledAt ?? ""}:${sub.retainedPlanCode ?? ""}`}
          profileId={profile.id}
        />
      )}

      {isOwner && sub && subscriptionLive && (ent.profilesIncluded ?? 1) > 1 && (
        <PlanSharingCard
          key={profile.id}
          ownerProfileId={profile.id}
          planLabel={planLabel(sub.planCode)}
          profilesIncluded={ent.profilesIncluded ?? 1}
          otherProfiles={profiles.filter((p) => p.id !== profile.id && p.role === "OWNER")}
        />
      )}

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Gift className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium text-foreground">Redeem a code</p>
            <HelpTip
              topic="Redeem a code"
              content="Gift or trial code — 8 to 16 letters or digits (no 0 or 1)."
              descriptionId={REDEEM_HELP_ID}
            />
          </div>
          {!isOwner && <p className="text-xs text-muted-foreground">Only the agency Owner can redeem codes.</p>}
        </div>
        <div className="flex w-full gap-1.5 sm:w-auto">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter code"
            aria-describedby={REDEEM_HELP_ID}
            disabled={!isOwner}
            maxLength={16}
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:w-48"
          />
          <Button
            size="sm"
            className="h-9"
            disabled={!isOwner || !REDEEM_CODE_PATTERN.test(code.trim()) || busy !== null}
            onClick={redeem}
          >
            {busy === "redeem" && <Spinner className="size-3.5" />}
            Redeem
          </Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-lg font-bold text-foreground">Choose a plan</h2>
            <HelpTip
              topic="Choose a plan"
              content="Upgrades apply right away and are prorated; downgrades and cancellations take effect at the end of the billing period."
            />
          </div>

          <div className="flex items-center gap-2 rounded-full border border-border px-2.5 py-1.5">
            <UserPlus className="size-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Extra seats</span>
            <button
              type="button"
              aria-label="Remove a seat"
              onClick={() => setExtraSeats((v) => Math.max(0, v - 1))}
              className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:text-foreground"
            >
              <Minus className="size-3" />
            </button>
            <span className="w-5 text-center text-xs font-semibold text-foreground tabular-nums">{extraSeats}</span>
            <button
              type="button"
              aria-label="Add a seat"
              onClick={() => setExtraSeats((v) => Math.min(MAX_EXTRA_SEATS, v + 1))}
              className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors hover:text-foreground"
            >
              <Plus className="size-3" />
            </button>
          </div>
        </div>

        <SegmentedToggle
          value={billingInterval}
          onChange={setBillingInterval}
          options={[
            { value: "MONTH", label: "Monthly" },
            { value: "YEAR", label: "Yearly" },
          ]}
        />
      </div>

      {!isOwner && (
        <p className="text-sm text-muted-foreground">Only the agency Owner can change the plan.</p>
      )}
      {cancelPendingUntil && sub?.status === "ACTIVE" && (
        <p className="text-sm text-muted-foreground">
          Switching to another plan also takes back your cancellation, so the plan keeps renewing.
        </p>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        {plans.map((plan) => {
          const price = billingInterval === "MONTH" ? plan.monthlyUsd : plan.annualMonthlyUsd
          const extraSeatCost = plan.extraSeatUsd && extraSeats > 0 ? plan.extraSeatUsd * extraSeats : 0
          const isCurrent = ent.hasSubscription && !ent.trialing && ent.planCode === plan.code
          const seatsAllowed = plan.seatCap == null || plan.seatsIncluded + extraSeats <= plan.seatCap
          const details = [
            `${plan.seatsIncluded} seats included${plan.seatCap ? ` (up to ${plan.seatCap})` : ""}`,
            plan.storageBytes == null ? "Unlimited storage" : `${formatStorage(plan.storageBytes)} storage`,
            plan.videoQuality ? (VIDEO_QUALITY_LABELS[plan.videoQuality] ?? plan.videoQuality) : null,
            plan.invoicesPerMonth == null ? "Unlimited invoices" : `${plan.invoicesPerMonth} invoices a month`,
            plan.portalClients == null ? "Unlimited portal clients" : `${plan.portalClients} portal clients`,
            plan.profilesIncluded
              ? `${plan.profilesIncluded} ${plan.profilesIncluded === 1 ? "profile" : "profiles"}`
              : null,
            ...plan.features.map(featureLabel),
          ].filter((line): line is string => Boolean(line))

          return (
            <Card key={plan.code} className={cn("flex flex-col gap-5 p-6", isCurrent && "ring-2 ring-primary")}>
              <div>
                <p className="text-sm font-medium text-muted-foreground">{plan.label}</p>
                <p className="mt-2 text-3xl font-bold text-foreground">
                  {formatUsd(price)}
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </p>
                {billingInterval === "YEAR" && (
                  <p className="mt-1 text-xs text-muted-foreground">Billed {formatUsd(price * 12)} a year</p>
                )}
                {extraSeatCost > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    + {formatUsd(extraSeatCost)}/mo for {extraSeats} extra {extraSeats === 1 ? "seat" : "seats"}
                  </p>
                )}
              </div>

              {isCurrent ? (
                <Button variant="outline" className="w-full" disabled>
                  Current plan
                </Button>
              ) : (
                <div className="flex flex-col gap-2">
                  <Button
                    className="w-full gap-1.5"
                    disabled={!isOwner || busy !== null || !seatsAllowed}
                    onClick={() => choosePlan(plan)}
                  >
                    {busy === `plan:${plan.code}` ? <Spinner className="size-4" /> : <CreditCard className="size-4" />}
                    {sub?.status === "ACTIVE" ? `Switch to ${plan.label}` : `Subscribe to ${plan.label}`}
                  </Button>
                  {!ent.hasSubscription && (plan.trialDays ?? 0) > 0 && (
                    <Button
                      variant="outline"
                      className="w-full"
                      disabled={!isOwner || busy !== null}
                      onClick={() => beginTrial(plan)}
                    >
                      {busy === `trial:${plan.code}` && <Spinner className="size-4" />}
                      Start {plan.trialDays}-day free trial
                    </Button>
                  )}
                  {!seatsAllowed && (
                    <p className="text-xs text-destructive">This plan allows up to {plan.seatCap} seats.</p>
                  )}
                </div>
              )}

              <ul className="flex flex-col gap-2 border-t border-border pt-5">
                {details.map((line) => (
                  <li key={line} className="flex items-start gap-2 text-sm text-foreground">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Need more seats or an Enterprise plan?{" "}
        <a href={SUPPORT_MAILTO} className="font-medium text-primary-ink hover:underline">
          Contact {SUPPORT_EMAIL}
        </a>
      </p>
    </div>
  )
}
