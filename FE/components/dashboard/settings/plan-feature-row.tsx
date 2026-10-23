import Link from "next/link"
import { Check, Lock } from "lucide-react"

import { Card } from "@/components/ui/card"
import { HelpTip } from "@/components/ui/help-tip"

/**
 * One capability and whether this agency's plan includes it — shown either way, so a locked feature reads as
 * "not on this plan" rather than simply missing. `href` points to where it's used or set up. What the feature does sits
 * behind the (?) next to its title.
 */
export default function PlanFeatureRow({
  title,
  description,
  available,
  detail,
  href,
  hrefLabel,
}: {
  title: string
  /** What the feature does — shown in the title's help tip. */
  description: string
  available: boolean
  /** Extra fact when available, e.g. a limit. */
  detail?: string
  href?: string
  hrefLabel?: string
}) {
  return (
    <Card className="flex flex-row items-start justify-between gap-4 p-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <p className="text-sm font-semibold">{title}</p>
          <HelpTip topic={title} content={description} />
        </div>
        {href && available && (
          <Link href={href} className="w-fit text-xs font-medium underline underline-offset-2">
            {hrefLabel ?? "Open"}
          </Link>
        )}
      </div>
      <span
        className={
          available
            ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            : "inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
        }
      >
        {available ? <Check className="size-3" /> : <Lock className="size-3" />}
        {available ? (detail ?? "Included") : "Not on this plan"}
      </span>
    </Card>
  )
}
