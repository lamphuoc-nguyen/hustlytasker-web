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
  "Velox quét thư mục tạo task",
  "Đăng task lên chợ",
  "Bảo vệ link review (mật khẩu, hạn, chặn tải)",
  "Bảng lương đầy đủ",
  "Hoá đơn cho khách",
  "Cổng khách hàng (The Desk)",
]

export const pricingPlans: PricingPlan[] = [
  {
    id: "studio",
    name: "Studio",
    tagline: "Phù hợp đội ngũ nhỏ mới bắt đầu",
    monthlyPriceVnd: 990000,
    yearlyMonthlyPriceVnd: 790000,
    features: ["5 ghế (tối đa 10)", "250 GB lưu trữ", "Video 1080p", ...sharedFeatures],
    extraFeatureCount: 1,
  },
  {
    id: "agency",
    name: "Agency",
    tagline: "Lựa chọn tốt nhất cho agency đang tăng trưởng",
    monthlyPriceVnd: 3290000,
    yearlyMonthlyPriceVnd: 2630000,
    features: ["15 ghế (tối đa 25)", "1 TB lưu trữ", "Video 1080p", ...sharedFeatures],
    extraFeatureCount: 7,
    popular: true,
  },
  {
    id: "scale",
    name: "Scale",
    tagline: "Cho vận hành quy mô lớn, nhiều ê-kíp",
    monthlyPriceVnd: 8290000,
    yearlyMonthlyPriceVnd: 6630000,
    features: ["30 ghế (tối đa 60)", "3 TB lưu trữ", "Video 4K", ...sharedFeatures],
    extraFeatureCount: 7,
  },
]

export const currentUsage = {
  planName: "Chưa có gói",
  seatsUsed: 1,
  seatsLimit: 3,
  storageUsedBytes: 0,
  storageLimitGb: 10,
}
