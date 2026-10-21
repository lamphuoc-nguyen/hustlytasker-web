"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, Sparkles, X } from "lucide-react"

import type { OnboardingProgress, ProfileRole, WorkspaceRole } from "@/lib/api"
import type { FolderResponse } from "@/lib/api/profile-folders"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useOnboarding } from "@/lib/hooks/use-onboarding"
import { useSampleProject } from "@/lib/hooks/use-sample-project"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { WHERE_FILES_GO_TIP } from "@/components/dashboard/where-files-go"

interface Step {
  key: keyof Pick<OnboardingProgress, "brand" | "deliverable" | "clientAccess" | "clientFeedback">
  title: string
  /** What the step means — behind the (?) after its title; the card face shows only its state and action. */
  detail: string | React.ReactNode[]
  /** Where to go to do it; null when it's something to wait for. */
  action: (p: OnboardingProgress) => { label: string; href: string } | null
}

const STEPS: Step[] = [
  {
    key: "brand",
    title: "Add your client",
    detail: "A brand for the client you're working with.",
    // Before the first brand, Global View shows "Create your first brand" instead of this card.
    action: () => null,
  },
  {
    key: "deliverable",
    title: "Upload a deliverable",
    // Owner rule (2026-10-20): the card's (?) replaces the "Raw footage vs. deliverables" popover that sat on this card,
    // so it holds that popover's text too — the shared copy (where-files-go.tsx), read the same way as on the project's
    // Raw files card.
    detail: ["Upload a cut on a task — it's what the client reviews. Raw footage goes elsewhere.", ...WHERE_FILES_GO_TIP],
    action: (p) =>
      p.taskId
        ? { label: "Open the latest task", href: `/dashboard/tasks/${p.taskId}` }
        : p.brandId
          ? { label: "Create a task", href: `/dashboard/projects/${p.brandId}` }
          : null,
  },
  {
    key: "clientAccess",
    title: "Give your client a way in",
    detail: "Share the project: a portal link, or invite them by email.",
    action: (p) => (p.brandId ? { label: "Share the project", href: `/dashboard/projects/${p.brandId}` } : null),
  },
  {
    key: "clientFeedback",
    title: "Get feedback and approval",
    detail: "Ticks itself when your client comments, approves or asks for changes.",
    action: () => null,
  },
]

/** A board as the Getting started rule reads it: its id, the viewer's role on it (from the API) and when it was made. */
export interface GuideBoard {
  id: string
  role: WorkspaceRole | null
  createdAt?: string | null
}

function createdTime(board: GuideBoard): number {
  const time = board.createdAt ? Date.parse(board.createdAt) : Number.NaN
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time
}

/**
 * WP2.E (PLAN-REVIEW #19) — the one rule for where Getting started lives, read by Global View (which mounts the card)
 * and by the top bar's chip (which leads there), so the chip never opens a page without the card.
 *
 * - The viewer is the agency's Owner or Supervisor (`profile.role` OWNER/ADMIN, the check the top bar already makes
 *   for the chip, `dashboard-navbar.tsx` `canSetUp`) **and** manages at least one board (`canManageWorkspace` on the
 *   board role the API sends; the board page shows the card on the same check, `tasks-view.tsx` `isWorkspaceAdmin`).
 * - The board is the active one if the viewer manages it, else the most recently created board they manage.
 *
 * Null means no card and no chip. Board roles only decide where the guide shows; they enable nothing.
 */
export function gettingStartedBoardId(
  profileRole: ProfileRole | null | undefined,
  boards: readonly GuideBoard[],
  activeBoardId: string | null | undefined
): string | null {
  if (profileRole !== "OWNER" && profileRole !== "ADMIN") return null
  const managed = boards.filter((board) => canManageWorkspace(board.role))
  if (managed.length === 0) return null
  if (activeBoardId && managed.some((board) => board.id === activeBoardId)) return activeBoardId
  return managed.reduce((latest, board) => (createdTime(board) > createdTime(latest) ? board : latest)).id
}

/** The boards as the rule reads them, from the folders the API lists for the viewer (`useActiveWorkspace`). */
function guideBoards(folders: readonly FolderResponse[] | null | undefined): GuideBoard[] {
  return (folders ?? []).map((folder) => ({ id: folder.id, role: folder.myRole, createdAt: folder.createdAt }))
}

/**
 * VX-E02 — the getting-started checklist: four steps from an empty account to the first review round, each ticked by
 * the real work (never by clicking it). Global View mounts it for the board `gettingStartedBoardId` picks (WP2.E), and a
 * board's own page for that board's managers (`tasks-view.tsx`). It can be closed — progress isn't lost, and the top
 * bar's "Getting started" chip brings it back on Global View (from md up, while steps are left, for the viewers
 * `gettingStartedBoardId` picks). It sits in the page, so it never covers a form. Its step action is an outline button:
 * the page's one lime button stays the page's own (New Task).
 */
export default function GettingStartedCard({ profileId, workspaceId }: { profileId: string; workspaceId: string }) {
  const { progress, done, total, complete, open, setOpen, refresh } = useOnboarding(profileId)
  const sample = useSampleProject(workspaceId)
  const { profile, profileFolders } = useActiveWorkspace()
  // The close button names the way back only where there is one: the chip's own rule, and steps still left (the chip
  // hides at 4/4). Its md breakpoint is handled where the words are drawn.
  const reopenable =
    !complete &&
    gettingStartedBoardId(profile?.id === profileId ? profile.role : null, guideBoards(profileFolders), null) !== null
  // Coming back to Global View right after doing a step shows it ticked, not a 30-second-old answer.
  useEffect(() => {
    void refresh()
  }, [refresh])
  if (!progress || !open) return null

  const next = STEPS.find((s) => !progress[s.key])

  return (
    <section aria-label="Getting started" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      {/* Below sm the sample button drops to its own row — beside the title it squeezed the text to one word a line. */}
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h2 className="font-heading text-section">
              {complete ? "You're set up — first review round done" : "Getting started"}
            </h2>
            <HelpTip
              topic="Getting started"
              content={
                complete
                  ? "Every step happened for real. You can close this for good."
                  : "From your first brand to your client's first approval."
              }
            />
          </div>
          {/* The count is the state; what the steps lead to is behind the (?). */}
          {!complete && (
            <p className="text-sm text-muted-foreground">
              {done} of {total} done
            </p>
          )}
        </div>
        {!complete && (
          // VX-E03: a finished example to compare against — optional, and never counted as the agency's client.
          <div className="order-last basis-full sm:order-none sm:basis-auto">
            <Button variant="outline" size="sm" className="gap-1.5" disabled={sample.busy} onClick={() => void sample.open()}>
              <Sparkles className="size-3.5" />
              {sample.sampleBrand ? "Open the sample project" : sample.busy ? "Creating..." : "Explore a sample project"}
            </Button>
          </div>
        )}
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(false)}>
          <X className="size-4" aria-hidden="true" />
          {/* The chip is drawn from md up only (`GettingStartedChip`), so the name that points at it is too; below md the
              name is "Close". Two whole names, one shown at a time, so neither is pieced together across elements. */}
          <span className={cn("sr-only", reopenable && "md:hidden")}>Close</span>
          {reopenable && <span className="sr-only hidden md:inline">Close — reopen it from Getting started</span>}
        </Button>
      </header>

      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / total) * 100}%` }} />
      </div>

      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {STEPS.map((step, i) => {
          const isDone = progress[step.key]
          const isNext = step === next
          const action = isNext ? step.action(progress) : null
          return (
            <li
              key={step.key}
              aria-current={isNext ? "step" : undefined}
              // The next step: a PrimaryDeep edge (>= 3:1 on card in light and dark; a lime edge on paper is ~1.3:1)
              // drawn twice as thick, so it doesn't rest on colour alone — not every step has an action to point at it.
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border p-3",
                isNext ? "border-primary-ink bg-primary/5 ring-1 ring-primary-ink ring-inset" : "border-border"
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                    isDone ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  )}
                >
                  {isDone ? <Check className="size-3" aria-label="Done" /> : i + 1}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={cn(isDone && "text-muted-foreground line-through")}>{step.title}</span>
                  <HelpTip topic={step.title} content={step.detail} />
                </span>
              </span>
              {action && (
                <Button
                  variant="outline"
                  size="xs"
                  className="mt-auto self-start"
                  nativeButton={false}
                  render={<Link href={action.href} />}
                >
                  {action.label}
                </Button>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/**
 * The top bar's way back to a closed checklist: "Getting started · 2/4", shown to people who can do the steps while
 * there are steps left. It hides itself unless `gettingStartedBoardId` finds a board for the card (WP2.E), so it never
 * opens Global View without the card; until the agency's boards are known it shows nothing.
 */
export function GettingStartedChip({ profileId }: { profileId: string }) {
  const router = useRouter()
  const { profile, profileFolders, workspaceId } = useActiveWorkspace()
  const { progress, done, total, complete, open, setOpen } = useOnboarding(profileId)
  const boardId = gettingStartedBoardId(profile?.id === profileId ? profile.role : null, guideBoards(profileFolders), workspaceId)
  if (!boardId || !progress || complete || open) return null
  return (
    <Button
      variant="outline"
      size="sm"
      className="hidden gap-1.5 md:inline-flex"
      onClick={() => {
        setOpen(true)
        router.push("/dashboard/tasks")
      }}
    >
      {/* The space keeps the name "Getting started 2/4" for screen readers; the flex gap draws the visual one. */}
      Getting started{" "}
      <span className="rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">
        {done}/{total}
      </span>
    </Button>
  )
}
