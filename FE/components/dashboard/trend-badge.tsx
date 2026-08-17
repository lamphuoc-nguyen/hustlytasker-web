import { ArrowUpRight } from "lucide-react"

export default function TrendBadge({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
      <ArrowUpRight className="size-3" />
      {value}
    </span>
  )
}
