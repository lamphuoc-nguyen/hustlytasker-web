"use client"

import { cn } from "@/lib/utils"

/** A review tool under the player — Comment · Section · Draw · Compare — on both the team's and the client's page. */
export default function ToolButton({
  icon: Icon,
  label,
  active = false,
  disabled = false,
  title,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  active?: boolean
  disabled?: boolean
  title?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      title={title}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:bg-muted"
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  )
}
