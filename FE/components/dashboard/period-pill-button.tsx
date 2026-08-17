import { ChevronDown } from "lucide-react"

export default function PeriodPillButton({ label }: { label: string }) {
  return (
    <button className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
      {label}
      <ChevronDown className="size-3" />
    </button>
  )
}
