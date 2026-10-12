export const VND_FORMATTER = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })

export const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})

export function formatVnd(amount: number): string {
  return `${VND_FORMATTER.format(Math.round(amount))} đ`
}

export function formatUsd(amount: number): string {
  return USD_FORMATTER.format(amount)
}
