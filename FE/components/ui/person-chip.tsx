import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

/**
 * Tones of the chip. Neutral for anyone else (border + avatar + name; hue stays reserved for status); the viewer gets
 * the NavLink "you are here" treatment (components/shell/app-sidebar.tsx) so "You" reads at a glance.
 * Pinned by lib/task-status.contrast.test.ts.
 */
export const PERSON_CHIP_TONES = {
  other: { chip: "border-border bg-card text-foreground", role: "text-muted-foreground" },
  you: { chip: "border-primary/25 bg-primary/10 text-primary-ink", role: "text-primary-ink" },
} as const

// Heights leave room for the avatar inside the 1 px border (--spacing is 0.22rem: h-7 = 24.6 px around a 21 px
// avatar, h-9 = 31.7 px around a 28 px one).
const SIZES = {
  sm: { chip: "h-7 gap-1.5 pr-2.5 pl-0.5 text-xs", avatar: "sm" as const },
  md: { chip: "h-9 gap-2 pr-3 pl-0.5 text-sm", avatar: "default" as const },
} as const

export interface PersonChipProps {
  /** The person's display name. Also the avatar's alt text and the source of its initials. */
  name: string
  avatarUrl?: string | null
  /** A role word shown after the name — "Editor", "Supervisor", "Client". Display text only. */
  roleWord?: string | null
  /** The signed-in viewer: the chip reads "You" instead of the name. */
  isYou?: boolean
  /** `sm` (12 px text, small avatar) for rows and lines, `md` (14 px) for headers. */
  size?: "sm" | "md"
  className?: string
}

/**
 * E3 · A person as avatar + name (+ role word), with "You" for the viewer. Presentation only: who the person is and
 * whether they are the viewer arrive as props.
 */
export function PersonChip({ name, avatarUrl, roleWord, isYou = false, size = "sm", className }: PersonChipProps) {
  const tone = isYou ? PERSON_CHIP_TONES.you : PERSON_CHIP_TONES.other
  const sizes = SIZES[size]
  return (
    <span
      data-slot="person-chip"
      data-you={isYou || undefined}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center rounded-full border font-medium whitespace-nowrap",
        sizes.chip,
        tone.chip,
        className
      )}
    >
      <Avatar size={sizes.avatar} aria-hidden="true">
        {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
        <AvatarFallback>{getInitials(name)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0 truncate">{isYou ? "You" : name}</span>
      {roleWord ? (
        <>
          {/* Not laid out in the flex row; keeps "Linh Editor" from reading as one word. */}
          {" "}
          <span className={cn("shrink-0 font-normal", tone.role)}>
            <span aria-hidden="true">· </span>
            {roleWord}
          </span>
        </>
      ) : null}
    </span>
  )
}

export default PersonChip
