/**
 * The public price list (landing + /pricing). The API's GET /billing/plans needs a session, so the public pages read
 * this static copy instead (API BillingPlanController). It mirrors the API's Plan rows — V17 seed + V19 USD seat
 * prices — and the Paddle catalog built from them; a price changed there has to change here too, or the pricing page
 * Paddle reviews stops matching what checkout charges.
 */

export type PlanCode = "STUDIO" | "AGENCY" | "SCALE"

export interface PublicPlan {
  code: PlanCode
  label: string
  tagline: string
  /** USD per month, billed monthly. */
  monthlyUsd: number
  /** USD per month, billed yearly (the year is 12 × this). */
  annualMonthlyUsd: number
  /** USD per extra seat per month, on either interval. */
  extraSeatUsd: number
  seatsIncluded: number
  seatCap: number
  storage: string
  video: string
  videoMinutesPerMonth: number
  /** null = unlimited. */
  invoicesPerMonth: number | null
  /** null = unlimited. */
  portalClients: number | null
  profilesIncluded: number
  features: string[]
  highlighted?: boolean
}

export const TRIAL_DAYS = 14

const STUDIO_FEATURES = [
  "Velox folder scanning",
  "Task marketplace",
  "Protected review links",
  "Full payroll",
  "Client invoicing",
  "Client portal",
  "White label",
]

const AGENCY_FEATURES = [
  ...STUDIO_FEATURES,
  "Payroll export",
  "Finance suite",
  "Client request intake",
  "MCP integration",
  "Version compare",
  "Team analytics & leaderboard",
]

export const PUBLIC_PLANS: PublicPlan[] = [
  {
    code: "STUDIO",
    label: "Studio",
    tagline: "For a small editing team getting organized.",
    monthlyUsd: 35,
    annualMonthlyUsd: 29,
    extraSeatUsd: 6,
    seatsIncluded: 5,
    seatCap: 10,
    storage: "250 GB",
    video: "1080p video review",
    videoMinutesPerMonth: 400,
    invoicesPerMonth: 5,
    portalClients: 10,
    profilesIncluded: 1,
    features: STUDIO_FEATURES,
  },
  {
    code: "AGENCY",
    label: "Agency",
    tagline: "For agencies running many clients and editors.",
    monthlyUsd: 119,
    annualMonthlyUsd: 99,
    extraSeatUsd: 5,
    seatsIncluded: 15,
    seatCap: 25,
    storage: "1 TB",
    video: "1080p video review",
    videoMinutesPerMonth: 1500,
    invoicesPerMonth: null,
    portalClients: null,
    profilesIncluded: 3,
    features: AGENCY_FEATURES,
    highlighted: true,
  },
  {
    code: "SCALE",
    label: "Scale",
    tagline: "For large teams and 4K production.",
    monthlyUsd: 299,
    annualMonthlyUsd: 249,
    extraSeatUsd: 4,
    seatsIncluded: 30,
    seatCap: 60,
    storage: "3 TB",
    video: "4K video review",
    videoMinutesPerMonth: 4000,
    invoicesPerMonth: null,
    portalClients: null,
    profilesIncluded: 5,
    features: AGENCY_FEATURES,
  },
]

/** The plan's limits as short lines, in the order the pricing cards list them. */
export function planLimits(plan: PublicPlan): string[] {
  return [
    `${plan.seatsIncluded} seats included (up to ${plan.seatCap})`,
    `${plan.storage} storage`,
    `${plan.video}, ${plan.videoMinutesPerMonth.toLocaleString("en-US")} processing minutes a month`,
    plan.invoicesPerMonth == null ? "Unlimited invoices" : `${plan.invoicesPerMonth} invoices a month`,
    plan.portalClients == null ? "Unlimited portal clients" : `${plan.portalClients} portal clients`,
    `${plan.profilesIncluded} ${plan.profilesIncluded === 1 ? "business profile" : "business profiles"}`,
  ]
}
