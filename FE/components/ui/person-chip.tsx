import { cn, getInitials } from "@/lib/utils"
import type { RemovedFrom } from "@/lib/api/types"
import { REMOVED_MARKER } from "@/lib/removed-member"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

/**
 * Tones of the chip. Neutral for anyone else (border + avatar + name; hue stays reserved for status); the viewer gets
 * the NavLink "you are here" treatment (components/shell/app-sidebar.tsx) so "You" reads at a glance. D13: a removed
 * person stays neutral too — the marker word says it (never a colour alone); the dashed edge only echoes it.
 * Pinned by lib/task-status.contrast.test.ts.
 */
export const PERSON_CHIP_TONES = {
  other: { chip: "border-border bg-card text-foreground", role: "text-muted-foreground" },
  you: { chip: "border-primary/25 bg-primary/10 text-primary-ink", role: "text-primary-ink" },
  /** `marker` is the line under the chip (`markerPlacement="below"`), on whatever surface holds the chip. */
  removed: { chip: "border-dashed border-border bg-card text-foreground", role: "text-muted-foreground", marker: "text-muted-foreground" },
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
  /**
   * D13 — the server marks this person removed: from the agency (`AGENCY`) or only from the task's folder (`FOLDER`).
   * The name stays and the marker word follows it. Null or absent: a member, or a server that doesn't say (as before).
   */
  removedFrom?: RemovedFrom | null
  /**
   * Where the marker goes: after the name inside the chip (`inline`, roomy headers) or on its own line under the chip
   * (`below`, narrow list cells and board cards, where a one-line chip would cut it off).
   */
  markerPlacement?: "inline" | "below"
  /** On the chip; with the marker `below`, on the block that holds the chip and its marker. */
  className?: string
}

/**
 * E3 · A person as avatar + name (+ role word), with "You" for the viewer. Presentation only: who the person is, whether
 * they are the viewer and whether they were removed (D13) arrive as props.
 */
export function PersonChip({
  name,
  avatarUrl,
  roleWord,
  isYou = false,
  size = "sm",
  removedFrom = null,
  markerPlacement = "inline",
  className,
}: PersonChipProps) {
  const marker = removedFrom ? REMOVED_MARKER[removedFrom] : null
  const tone = isYou ? PERSON_CHIP_TONES.you : marker ? PERSON_CHIP_TONES.removed : PERSON_CHIP_TONES.other
  const sizes = SIZES[size]
  const below = !!marker && markerPlacement === "below"
  const chip = (
    <span
      data-slot="person-chip"
      data-you={isYou || undefined}
      data-removed={removedFrom ?? undefined}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center rounded-full border font-medium whitespace-nowrap",
        sizes.chip,
        tone.chip,
        marker && "border-dashed",
        !below && className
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
      {marker && !below ? (
        <>
          {" "}
          {/* The word itself is the marker; it never truncates — the name gives way first. */}
          <span data-slot="person-chip-marker" className={cn("shrink-0 font-normal", tone.role)}>
            <span aria-hidden="true">· </span>
            {marker}
          </span>
        </>
      ) : null}
    </span>
  )
  if (!below) return chip
  return (
    <span className={cn("inline-flex max-w-full min-w-0 flex-col items-start gap-0.5", className)}>
      {chip}
      {/* Its own line (the meta role, 12 px): always whole, wrapping in a very narrow cell rather than being cut. */}
      <span data-slot="person-chip-marker" className={cn("max-w-full px-1 type-meta font-normal", PERSON_CHIP_TONES.removed.marker)}>
        {marker}
      </span>
    </span>
  )
}

export default PersonChip
