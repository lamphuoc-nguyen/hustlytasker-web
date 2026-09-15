export type BillingCycle = "monthly" | "yearly"

export interface PricingPlan {
  id: string
  name: string
  tagline: string
  monthlyPriceVnd: number
  /** Discounted monthly-equivalent price when billed yearly (~20% off). */
  yearlyMonthlyPriceVnd: number
  features: string[]
  extraFeatureCount: number
  popular?: boolean
}

const sharedFeatures = [
  "Velox scans folders to create tasks",
  "Post tasks to the marketplace",
  "Protected review links (password, expiry, download blocking)",
  "Full payroll",
  "Client invoicing",
  "Client portal (The Desk)",
]

export const pricingPlans: PricingPlan[] = [
  {
    id: "studio",
    name: "Studio",
    tagline: "Great for small teams just getting started",
    monthlyPriceVnd: 990000,
    yearlyMonthlyPriceVnd: 790000,
    features: ["5 seats (up to 10)", "250 GB storage", "1080p video", ...sharedFeatures],
    extraFeatureCount: 1,
  },
  {
    id: "agency",
    name: "Agency",
    tagline: "The best choice for growing agencies",
    monthlyPriceVnd: 3290000,
    yearlyMonthlyPriceVnd: 2630000,
    features: ["15 seats (up to 25)", "1 TB storage", "1080p video", ...sharedFeatures],
    extraFeatureCount: 7,
    popular: true,
  },
  {
    id: "scale",
    name: "Scale",
    tagline: "For large-scale operations with multiple crews",
    monthlyPriceVnd: 8290000,
    yearlyMonthlyPriceVnd: 6630000,
    features: ["30 seats (up to 60)", "3 TB storage", "4K video", ...sharedFeatures],
    extraFeatureCount: 7,
  },
]

export const currentUsage = {
  planName: "No plan yet",
  seatsUsed: 1,
  seatsLimit: 3,
  storageUsedBytes: 0,
  storageLimitGb: 10,
}
