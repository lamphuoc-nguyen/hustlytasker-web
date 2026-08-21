"use client"

import { useState } from "react"
import { Check, CreditCard, Gift, HardDrive, Lock, Minus, Plus, UserPlus, Users } from "lucide-react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { currentUsage, pricingPlans, type BillingCycle } from "@/lib/mock/billing"

const vndFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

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
        <h1 className="font-heading text-3xl font-bold text-foreground">Gói cước</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Gói sử dụng Velox của tổ chức — thanh toán chuyển khoản qua SePay hoặc nhập code.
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
                Chọn gói bên dưới hoặc nhập code dùng thử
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
              Ghế đang dùng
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
              Dung lượng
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
              Tính theo file đang hiển thị — thùng rác không tính.
            </p>
          </div>

          <div className="rounded-lg border border-border p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Gift className="size-3.5" />
              Nhập code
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
                Dùng
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Code dùng thử / code tặng — không có số 0 và I.
            </p>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-foreground">Chọn gói</h2>

          <div className="flex items-center gap-2 rounded-full border border-border px-2.5 py-1.5">
            <UserPlus className="size-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">Ghế thêm</span>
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

        <div className="inline-flex items-center gap-1 rounded-full border border-border p-1">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              cycle === "monthly"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Hàng tháng
          </button>
          <button
            type="button"
            onClick={() => setCycle("yearly")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              cycle === "yearly"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Trả năm (rẻ hơn ~20%)
          </button>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {pricingPlans.map((plan) => {
          const price = cycle === "monthly" ? plan.monthlyPriceVnd : plan.yearlyMonthlyPriceVnd

          return (
            <Card
              key={plan.id}
              className={cn(
                "relative flex flex-col gap-5 p-6",
                plan.popular && "border-2 border-foreground"
              )}
            >
              {plan.popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-foreground px-3 py-1 text-[11px] font-semibold text-background">
                  Phổ biến
                </span>
              )}

              <div>
                <p className="text-sm font-medium text-muted-foreground">{plan.name}</p>
                <p className="mt-2 text-3xl font-bold text-foreground">
                  {vndFormatter.format(price)} đ
                  <span className="text-sm font-normal text-muted-foreground">/tháng</span>
                </p>
                {cycle === "yearly" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Thanh toán {vndFormatter.format(price * 12)} đ/năm
                  </p>
                )}
                <p className="mt-3 text-sm font-semibold text-foreground">{plan.tagline}</p>
              </div>

              <Button variant={plan.popular ? "default" : "outline"} className="w-full">
                <CreditCard className="size-4" />
                Chọn gói này
              </Button>

              <div className="flex flex-col gap-2 border-t border-border pt-5">
                {plan.features.map((feature) => (
                  <div key={feature} className="flex items-start gap-2 text-sm text-foreground">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                    <span>{feature}</span>
                  </div>
                ))}
                {plan.extraFeatureCount > 0 && (
                  <p className="pl-6 text-xs text-muted-foreground">
                    + {plan.extraFeatureCount} tính năng khác
                  </p>
                )}
              </div>
            </Card>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Nâng gói giữa kỳ: số ngày còn lại của gói cũ được quy đổi tỷ lệ giá trị vào gói mới (làm
        tròn có lợi cho bạn). Cần thêm ghế hoặc gói Enterprise?{" "}
        <a href="mailto:support@hustlytasker.xyz" className="text-amber-500 hover:underline">
          Liên hệ support@hustlytasker.xyz
        </a>
      </p>
    </div>
  )
}
