import { readdirSync, readFileSync, type Dirent } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { createElement } from "react"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { cn } from "@/lib/utils"
import { badgeVariants as reuiBadgeVariants } from "@/components/reui/badge"
import { badgeVariants as uiBadgeVariants } from "@/components/ui/badge"
import { WorkspaceLoading } from "@/components/dashboard/workspace-gate"

/*
 * WP3.D (AUDIT 1.1 and 1.5, DESIGN-SYSTEM §10): the small-type and states sweep, kept from coming back.
 * Reads the web source as text (tests are skipped) and checks:
 * - the 12 px floor: no text under 11 px anywhere, and 11 px only for counters, keyboard hints and the rail labels
 *   WP2.C sized (pinned by components/ui/lock-badge.test.tsx); each one is listed below with what it is;
 * - one loading string: "Loading…" (plus the few named exceptions below), never "Loading..." or "Loading <thing>...";
 * - no light-mode -600 amber / emerald left as text (the icons that keep it clear the 3:1 non-text bar).
 * The patterns are built from regular expressions, not written out as class names, so Tailwind's source scan doesn't
 * pick a small size back up from this file.
 */

const FE = join(dirname(fileURLToPath(import.meta.url)), "..")
const SOURCE_DIRS = ["app", "components", "lib", "hooks"]

function walk(dir: string, out: string[]) {
  let entries: Dirent[]
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) out.push(path)
  }
}

const SOURCES: { file: string; text: string }[] = (() => {
  const files: string[] = []
  for (const dir of SOURCE_DIRS) walk(join(FE, dir), files)
  return files.map((path) => ({ file: relative(FE, path).replace(/\\/g, "/"), text: readFileSync(path, "utf8") }))
})()

/** Every arbitrary text size, in px: a `text-[Npx]` / `text-[Nrem]` class or a numeric inline `fontSize`. */
function textSizesPx(text: string): number[] {
  const sizes: number[] = []
  for (const m of text.matchAll(/text-\[(\d+(?:\.\d+)?)(px|rem)\]/g)) sizes.push(m[2] === "rem" ? Number(m[1]) * 16 : Number(m[1]))
  for (const m of text.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)\b/g)) sizes.push(Number(m[1]))
  return sizes
}

/** The 11 px that stay: what each one is. Anything else at 11 px is a finding. */
const ELEVEN_PX: Record<string, { count: number; why: string }> = {
  "components/dashboard/account-menu.tsx": { count: 1, why: "rail label (WP2.C)" },
  "components/dashboard/dashboard-sidebar.tsx": { count: 1, why: "rail label (WP2.C)" },
  "components/shell/shell-rail.tsx": { count: 1, why: "rail label (WP2.C)" },
  "components/dashboard/action-items-view.tsx": { count: 1, why: "counter" },
  "components/dashboard/comment-unread-badge.tsx": { count: 1, why: "counter" },
  "components/dashboard/dashboard-navbar.tsx": { count: 1, why: "counter" },
  "components/dashboard/discussion/discussions-view.tsx": { count: 3, why: "unread counters" },
  "components/dashboard/feedback-badge.tsx": { count: 1, why: "counter" },
  "components/dashboard/getting-started-card.tsx": { count: 1, why: "counter (done/total)" },
  "components/dashboard/hq/hq-board-tree.tsx": { count: 1, why: "counter" },
  "components/dashboard/hq/hq-view.tsx": { count: 1, why: "counter" },
  "components/dashboard/project/project-view.tsx": { count: 1, why: "unread counter" },
  "components/dashboard/review/document-review-view.tsx": { count: 1, why: "tab counter" },
  "components/dashboard/review/open-feedback-list.tsx": { count: 1, why: "unread counter" },
  "components/dashboard/task-comments.tsx": { count: 1, why: "reaction counter" },
  "components/dashboard/task-toolbar.tsx": { count: 1, why: "counter" },
  "components/dashboard/video-review-view.tsx": { count: 1, why: "tab counter" },
  "components/portal/portal-correspondence-view.tsx": { count: 1, why: "reaction counter" },
  "components/review-share/guest-comments-panel.tsx": { count: 1, why: "reaction counter" },
  "components/shell/app-sidebar.tsx": { count: 1, why: "counter" },
  "components/reui/badge.tsx": { count: 1, why: "the `xs` size, for counters only" },
  "components/dashboard/client/invoice-editor/paper/editable-text.tsx": { count: 1, why: "character counter" },
  "components/dashboard/client/invoice-editor/chrome/action-bar.tsx": { count: 1, why: "keyboard hint" },
  "components/dashboard/client/invoice-editor/chrome/editor-toolbar.tsx": { count: 1, why: "keyboard hint" },
  "components/dashboard/create-client-dialog.tsx": { count: 1, why: "keyboard hint" },
  "components/dashboard/review/review-player-bar.tsx": { count: 1, why: "keyboard hint" },
}

/** Visible "Loading <thing>…" lines that stay, and why. Plain "Loading…" is the one loading string. */
const LOADING_EXCEPTIONS: Record<string, string> = {
  "Loading more…": "a list that is already showing fetches its next page (reui cascader and filters)",
  "Loading billable tasks…": "the invoice editor's B01 reason why Create waits, not a loading indicator",
  "Loading details…": "screen-reader-only status in the Details panel",
}

/** Icons that keep -600 amber / emerald: non-text, each >= 3:1 on its surface (the text all moved to -800). */
const SIX_HUNDRED_ICONS: Record<string, number> = {
  "components/dashboard/change-password-card.tsx": 1,
  "components/dashboard/client/invoice-editor/chrome/editor-overlays.tsx": 1,
  "components/dashboard/client/invoice-editor/paper/invoice-paper.tsx": 1,
  "components/dashboard/client/invoice-editor/paper/line-items.tsx": 1,
  "components/dashboard/review/video-review-panels.tsx": 3,
  "components/portal/portal-updates-card.tsx": 1,
  "components/ui/form-alert.tsx": 1,
  "components/ui/toast.tsx": 1,
}

describe("WP3.D small-type sweep", () => {
  it("reads the source it is meant to guard", () => {
    expect(SOURCES.length).toBeGreaterThan(300)
    expect(SOURCES.some((s) => s.file === "components/dashboard/video-review-view.tsx")).toBe(true)
  })

  it("has no text under 11 px", () => {
    const below = SOURCES.flatMap(({ file, text }) =>
      textSizesPx(text)
        .filter((px) => px < 11)
        .map((px) => `${file}: ${px}px`)
    )
    expect(below).toEqual([])
  })

  it("keeps 11 px for counters, keyboard hints and the rail labels only", () => {
    const found: Record<string, number> = {}
    for (const { file, text } of SOURCES) {
      // Anything from 11 px up to (not including) the 12 px floor counts, so an 11.2 px (0.7rem) can't slip past.
      const n = textSizesPx(text).filter((px) => px >= 11 && px < 12).length
      if (n > 0) found[file] = n
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(ELEVEN_PX).map(([file, { count }]) => [file, count])))
  })

  it("gives the small Badge sizes the 12 px floor (sm) and keeps 11 px for the counter-only xs", () => {
    expect(cn(reuiBadgeVariants({ size: "sm" }))).toMatch(/(^|\s)text-xs(\s|$)/)
    expect(textSizesPx(cn(reuiBadgeVariants({ size: "xs" })))).toEqual([11])
    expect(cn(uiBadgeVariants({ size: "sm" }))).toMatch(/(^|\s)text-xs(\s|$)/)
  })
})

describe("WP3.D one loading string", () => {
  it("CO-33: the cold-load gate and the shell say the page's own \"Loading…\" (they said \"Loading workspace…\")", () => {
    render(createElement(WorkspaceLoading))
    expect(screen.getByText("Loading…")).toBeInTheDocument()
    const shell = SOURCES.find((s) => s.file === "components/dashboard/dashboard-shell.tsx")?.text ?? ""
    expect(shell).toMatch(/<Suspense fallback=\{<div className="[^"]*">Loading…<\/div>\}>/)
  })

  it('never writes "Loading..." with three dots', () => {
    const dotted = SOURCES.filter(({ text }) => /Loading[^"'`<>\n]{0,40}\.\.\./.test(text)).map((s) => s.file)
    expect(dotted).toEqual([])
  })

  it('says "Loading…", except for the named few', () => {
    const variants = new Set<string>()
    for (const { text } of SOURCES) {
      for (const m of text.matchAll(/Loading(?: [A-Za-z][A-Za-z' ]*)?…/g)) variants.add(m[0])
    }
    expect([...variants].sort()).toEqual(["Loading…", ...Object.keys(LOADING_EXCEPTIONS)].sort())
  })
})

describe("WP3.D semantic text contrast", () => {
  it("leaves light -600 amber / emerald only on the icons that clear 3:1", () => {
    const found: Record<string, number> = {}
    for (const { file, text } of SOURCES) {
      const n = [...text.matchAll(/(?<![:\w-])text-(?:amber|emerald)-600\b/g)].length
      if (n > 0) found[file] = n
    }
    expect(found).toEqual(SIX_HUNDRED_ICONS)
  })
})
