import type { ReactNode } from "react"
import { Building2, Clapperboard, Crown, Layers, ShieldCheck, UserRound, type LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { HelpTip } from "@/components/ui/help-tip"

/** The role words the product uses (owner decision D3), plus the agency-wide summary for someone with several. */
export type RoleWord = "Owner" | "Supervisor" | "Editor" | "Client" | "Guest" | "Mixed roles"

const ROLE_ICONS: Record<RoleWord, LucideIcon> = {
  Owner: Crown,
  Supervisor: ShieldCheck,
  Editor: Clapperboard,
  Client: Building2,
  Guest: UserRound,
  "Mixed roles": Layers,
}

/**
 * Neutral on purpose: hue stays reserved for status, so a role reads by its icon and word.
 * Pinned by lib/task-status.contrast.test.ts.
 */
export const ROLE_TAG_TONE = { pill: "border-border bg-card text-foreground", icon: "text-muted-foreground" } as const

export interface RoleTagProps {
  role: RoleWord
  /** Where the role applies — a folder name, "All folders". Shown after the role: "Editor · Tháng 9/2026". */
  scope?: string | null
  /** The explanation behind one (?) next to the tag (e.g. what this role may do here). An array is paragraphs. */
  help?: ReactNode
  className?: string
}

/**
 * E3 · The viewer's (or a member's) role as a neutral outline pill with an icon. Display text only: the role word
 * never decides what anyone may do — that comes from the access data the API sends.
 */
export function RoleTag({ role, scope, help, className }: RoleTagProps) {
  const Icon = ROLE_ICONS[role]
  return (
    <span data-slot="role-tag" className={cn("inline-flex max-w-full min-w-0 items-center gap-1", className)}>
      <span
        className={cn(
          "inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap",
          ROLE_TAG_TONE.pill
        )}
      >
        <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", ROLE_TAG_TONE.icon)} />
        <span className="min-w-0 truncate">{scope ? `${role} · ${scope}` : role}</span>
      </span>
      {/* Empty help (an empty permission list, an empty string) shows no (?): a tip with nothing behind it is noise. */}
      {(Array.isArray(help) ? help.length > 0 : help != null && help !== false && help !== "") ? (
        <HelpTip label={role === "Mixed roles" ? "About mixed roles" : `About the ${role} role`} content={help} />
      ) : null}
    </span>
  )
}

export default RoleTag
