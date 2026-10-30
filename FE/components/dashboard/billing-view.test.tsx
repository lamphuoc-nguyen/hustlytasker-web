import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { ApiResponse, EntitlementsResponse, PlanResponse, SubscriptionResponse, UsageResponse } from "@/lib/api"
import { ApiError, getEntitlements, getPlans, getSubscription, getUsage, resumeSubscription } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import BillingView from "./billing-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Plans & Billing prints names, figures and states; the sentences that
 * explained the page, the code field and the plan-change rules sit behind a (?) next to their titles.
 */

const state = vi.hoisted(() => ({ role: "OWNER" as "OWNER" | "ADMIN" }))

vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: state.role },
    profiles: [{ id: "p-1", name: "Northstar Studio", role: state.role }],
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getPlans: vi.fn(),
    getEntitlements: vi.fn(),
    getUsage: vi.fn(),
    getSubscription: vi.fn(),
    resumeSubscription: vi.fn(),
  }
})

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }))

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const PLAN: PlanResponse = {
  code: "STARTER" as PlanResponse["code"],
  label: "Starter",
  monthlyUsd: 29,
  annualMonthlyUsd: 24,
  seatsIncluded: 3,
  seatCap: 10,
  extraSeatUsd: 8,
  storageBytes: 250e9,
  trialDays: 14,
  videoQuality: null,
  fairUseMinutesPerMonth: null,
  invoicesPerMonth: 20,
  portalClients: 5,
  profilesIncluded: 1,
  retentionDays: null,
  features: [],
}

const ENTITLEMENTS: EntitlementsResponse = {
  profileId: "p-1",
  hasSubscription: false,
  isOwner: true,
  planCode: null,
  status: "ACTIVE" as EntitlementsResponse["status"],
  trialing: false,
  readOnly: false,
  enforced: true,
  enforcementStart: null,
  features: [],
  seatLimit: 3,
  storageLimitBytes: 250e9,
  invoicesPerMonth: 20,
  portalClients: 5,
  profilesIncluded: 1,
  effectiveEnd: null,
  daysLeft: null,
  graceEndsAt: null,
}

const USAGE: UsageResponse = {
  seatsUsed: 2,
  seatLimit: 3,
  storageUsedBytes: 1e9,
  storageLimitBytes: 250e9,
  invoicesThisMonth: 4,
  invoicesPerMonth: 20,
  portalClients: 1,
  portalClientsLimit: 5,
  poolProfiles: 1,
  profilesIncluded: 1,
  enforced: true,
}

const PAGE_HELP = "Northstar Studio's plan, usage and payments. Payments are handled securely by Paddle."
const CODE_HELP = "Gift or trial code — 8 to 16 letters or digits (no 0 or 1)."
const PLAN_RULES =
  "Upgrades apply right away and are prorated; downgrades and cancellations take effect at the end of the billing period."

beforeEach(() => {
  state.role = "OWNER"
  vi.mocked(getPlans).mockReset().mockResolvedValue(ok([PLAN]))
  vi.mocked(getEntitlements).mockReset().mockResolvedValue(ok(ENTITLEMENTS))
  vi.mocked(getUsage).mockReset().mockResolvedValue(ok(USAGE))
  vi.mocked(getSubscription).mockReset().mockRejectedValue(new Error("none"))
  vi.mocked(resumeSubscription).mockReset()
  vi.mocked(toast.add).mockReset()
})

describe("BillingView — help tips", () => {
  it("puts the page's subtitle in the title's tip", async () => {
    render(<BillingView />)
    await screen.findByText("Redeem a code")
    expect(screen.getByRole("button", { name: "About Plans & Billing" })).toHaveAccessibleDescription(PAGE_HELP)
    expect(screen.getByText(PAGE_HELP)).not.toBeVisible()
  })

  it("keeps the code format behind the (?) and as the code field's description", async () => {
    render(<BillingView />)
    await screen.findByText("Redeem a code")
    expect(screen.getByRole("button", { name: "About Redeem a code" })).toHaveAccessibleDescription(CODE_HELP)
    expect(screen.getByPlaceholderText("Enter code")).toHaveAccessibleDescription(CODE_HELP)
    expect(screen.getByText(CODE_HELP)).not.toBeVisible()
    expect(screen.queryByText("Only the agency Owner can redeem codes.")).not.toBeInTheDocument()
  })

  it("still prints the permission lines for someone who isn't the owner", async () => {
    state.role = "ADMIN"
    render(<BillingView />)
    await screen.findByText("Redeem a code")
    expect(screen.getByText("Only the agency Owner can redeem codes.")).toBeVisible()
    expect(screen.getByText("Only the agency Owner can change the plan.")).toBeVisible()
  })

  it("moves the plan-change rules into the Choose a plan tip and keeps the support link visible", async () => {
    render(<BillingView />)
    await screen.findByText("Choose a plan")
    expect(screen.getByRole("button", { name: "About Choose a plan" })).toHaveAccessibleDescription(PLAN_RULES)
    expect(screen.getByText(PLAN_RULES)).not.toBeVisible()
    expect(screen.getByText("Need more seats or an Enterprise plan?", { exact: false })).toBeVisible()
    expect(screen.getByRole("link", { name: "Contact support@hustlytasker.com" })).toHaveAttribute(
      "href",
      "mailto:support@hustlytasker.com"
    )
  })
})

/**
 * Resume (API E2E_BILLING_FIX C5/C6, N73): a plan canceled at period end stays ACTIVE with `canceledAt` set until the
 * period ends. The owner can take the cancellation back with POST /billing/resume — no charge, same renewal date.
 */
describe("BillingView — resume a canceled plan", () => {
  const DAY = 24 * 60 * 60 * 1000
  const periodEnd = new Date(Date.now() + 12 * DAY).toISOString()
  const endLabel = new Date(periodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })

  function canceledSubscription(overrides: Partial<SubscriptionResponse> = {}): SubscriptionResponse {
    return {
      id: "s-1",
      ownerProfileId: "p-1",
      planCode: "STARTER" as SubscriptionResponse["planCode"],
      status: "ACTIVE" as SubscriptionResponse["status"],
      billingInterval: "MONTH",
      purchasedSeats: null,
      trialEndsAt: null,
      currentPeriodStart: new Date(Date.now() - 18 * DAY).toISOString(),
      currentPeriodEnd: periodEnd,
      graceEndsAt: null,
      canceledAt: new Date(Date.now() - DAY).toISOString(),
      hasOverride: false,
      overrideSeats: null,
      overrideStorageBytes: null,
      overrideUntil: null,
      createdAt: new Date(Date.now() - 40 * DAY).toISOString(),
      retainedPlanCode: null,
      effectivePlanFrom: null,
      ...overrides,
    }
  }

  function withCanceledPlan(overrides: Partial<SubscriptionResponse> = {}) {
    vi.mocked(getEntitlements).mockResolvedValue(
      ok({ ...ENTITLEMENTS, hasSubscription: true, planCode: "STARTER" as EntitlementsResponse["planCode"] }),
    )
    vi.mocked(getSubscription).mockResolvedValue(ok(canceledSubscription(overrides)))
  }

  it("says when the canceled plan ends and offers Resume plan instead of Cancel plan", async () => {
    withCanceledPlan()
    render(<BillingView />)
    expect(await screen.findByText(`Your Starter plan is canceled and ends on ${endLabel}.`, { exact: false })).toBeVisible()
    expect(screen.getByRole("button", { name: "Resume plan" })).toBeEnabled()
    expect(screen.queryByRole("button", { name: "Cancel plan" })).not.toBeInTheDocument()
  })

  it("resumes the plan and reloads it", async () => {
    withCanceledPlan()
    vi.mocked(resumeSubscription).mockResolvedValue(ok(canceledSubscription({ canceledAt: null })))
    render(<BillingView />)
    fireEvent.click(await screen.findByRole("button", { name: "Resume plan" }))
    await waitFor(() => expect(resumeSubscription).toHaveBeenCalledWith("p-1"))
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ type: "success", title: "Plan resumed" })),
    )
    await waitFor(() => expect(getSubscription).toHaveBeenCalledTimes(2))
  })

  it("explains a refused resume in English, not the backend's text", async () => {
    withCanceledPlan()
    vi.mocked(resumeSubscription).mockRejectedValue(new ApiError(400, "Gói không ở trạng thái chờ huỷ", 1635))
    render(<BillingView />)
    fireEvent.click(await screen.findByRole("button", { name: "Resume plan" }))
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          description: "There's no cancellation to undo — the plan is already active, or its paid period has ended.",
        }),
      ),
    )
  })

  it("offers nothing to resume once the paid period is over", async () => {
    withCanceledPlan({ currentPeriodEnd: new Date(Date.now() - DAY).toISOString(), status: "CANCELED" as SubscriptionResponse["status"] })
    render(<BillingView />)
    await screen.findByText("Redeem a code")
    expect(screen.queryByRole("button", { name: "Resume plan" })).not.toBeInTheDocument()
  })

  it("warns that switching plan also takes the cancellation back", async () => {
    withCanceledPlan()
    render(<BillingView />)
    expect(
      await screen.findByText("Switching to another plan also takes back your cancellation, so the plan keeps renewing."),
    ).toBeVisible()
  })
})
