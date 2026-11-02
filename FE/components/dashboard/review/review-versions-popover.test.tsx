import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ReviewAssetVersionItem } from "@/lib/api"
import ReviewVersionsPopover, { VERSION_TRIGGER_TONES, versionStatusText } from "./review-versions-popover"

/**
 * WCAG 2.x contrast of a trigger tone (CO-03), the way lib/task-status.contrast.test.ts computes it: the tint at its
 * alpha over the surface, the text over that. sRGB values: Tailwind 4.3.3 theme.css (amber) and app/globals.css (tokens).
 */
const COLOURS: Record<string, { light: string; dark: string }> = {
  "amber-500": { light: "#fe9a00", dark: "#fe9a00" },
  "amber-700": { light: "#bb4d00", dark: "#bb4d00" },
  "amber-800": { light: "#973c00", dark: "#973c00" },
  "amber-300": { light: "#ffd230", dark: "#ffd230" },
  primary: { light: "#b7f34a", dark: "#b7f34a" },
  "primary-ink": { light: "#3f6212", dark: "#b7f34a" },
}
// The trigger sits in the task header and on the review page (bg-background); card and menu are checked too.
const SURFACES = {
  light: { page: "#f2f1eb", card: "#faf9f4", popover: "#ffffff" },
  dark: { page: "#000000", popover: "#262624" },
} as const

type RGB = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const lum = (c: RGB) =>
  c
    .map((v) => v / 255)
    .map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
    .reduce((sum, s, i) => sum + s * [0.2126, 0.7152, 0.0722][i], 0)
const mix = (fg: RGB, alpha: number, bg: RGB) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB

/** Text over its tint over `surface`; `hovered` reads the `hover:` fill instead of the resting one. */
function triggerRatio(tone: string, theme: "light" | "dark", surface: string, hovered = false): number {
  const classes = tone.split(" ")
  const plain = (prefix: string) => classes.filter((c) => c.startsWith(prefix)).at(-1)
  const text = (theme === "dark" && plain("dark:text-")?.slice(5)) || plain("text-")!
  const bg = (hovered ? plain("hover:bg-")?.slice(6) : undefined) ?? plain("bg-")!
  const [bgName, bgAlpha] = bg.slice(3).split("/")
  const fill = mix(rgb(COLOURS[bgName][theme]), Number(bgAlpha) / 100, rgb(surface))
  const ink = rgb(COLOURS[text.slice(5)][theme])
  const [hi, lo] = [lum(ink), lum(fill)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}

function version(id: string, versionNumber: number, overrides: Partial<ReviewAssetVersionItem> = {}): ReviewAssetVersionItem {
  return {
    id,
    versionNumber,
    fileName: `cut-v${versionNumber}.mp4`,
    mimeType: "video/mp4",
    sizeBytes: 1,
    pipelineStatus: "READY",
    reviewState: "AWAITING_REVIEW",
    durationMs: 60_000,
    width: 1920,
    height: 1080,
    uploaderId: null,
    commentCount: 0,
    createdAt: "2026-10-01T10:00:00Z",
    readyAt: "2026-10-01T10:01:00Z",
    current: false,
    playbackId: null,
    thumbnailToken: null,
    ...overrides,
  }
}

describe("versionStatusText", () => {
  it.each([
    [{ pipelineStatus: "UPLOADING", reviewState: "DRAFT" }, "Uploading"],
    [{ pipelineStatus: "UPLOADED", reviewState: "DRAFT" }, "Uploaded"],
    [{ pipelineStatus: "PROCESSING", reviewState: "DRAFT" }, "Processing"],
    [{ pipelineStatus: "FAILED", reviewState: "DRAFT" }, "Failed"],
    [{ pipelineStatus: "READY", reviewState: "AWAITING_REVIEW" }, "Ready"],
    [{ pipelineStatus: "READY", reviewState: "DRAFT" }, "Ready"],
    // Only a decision on the client's review link sets these (GuestDecisionServiceImpl → casReviewState).
    [{ pipelineStatus: "READY", reviewState: "CHANGES_REQUESTED" }, "Client requested changes"],
    [{ pipelineStatus: "READY", reviewState: "APPROVED" }, "Client approved"],
  ] as const)("%o reads %s", (v, text) => {
    expect(versionStatusText(v)).toBe(text)
  })
})

describe("ReviewVersionsPopover", () => {
  function open(versions: ReviewAssetVersionItem[], draftVersionIds?: ReadonlySet<string>) {
    render(
      <ReviewVersionsPopover
        versions={versions}
        currentNumber={4}
        value="v3"
        onChange={vi.fn()}
        uploaderName={() => null}
        draftVersionIds={draftVersionIds}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /versions$/ }))
    return screen.findByRole("dialog")
  }

  it("shows every version's own status as text, ready ones included", async () => {
    const panel = await open([
      version("v1", 1, { reviewState: "CHANGES_REQUESTED" }),
      version("v2", 2, { reviewState: "APPROVED" }),
      version("v3", 3),
      version("v4", 4, { pipelineStatus: "PROCESSING", reviewState: "DRAFT", current: true }),
      version("v5", 5, { pipelineStatus: "FAILED", reviewState: "DRAFT" }),
    ])
    const rows = within(panel).getAllByRole("listitem")
    const status = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-slot="version-status"]')
    expect(rows.map((row) => status(row)?.textContent)).toEqual([
      "·Failed",
      "·Processing",
      "·Ready",
      "·Client approved",
      "·Client requested changes",
    ])
    for (const row of rows) expect(status(row)).toHaveClass("text-xs")
    expect(status(rows[0])).toHaveClass("text-destructive")
    // A version that can't be opened yet stays readable: not dimmed.
    expect(within(rows[1]).getByRole("button")).toBeDisabled()
    expect(within(rows[1]).getByRole("button").className).not.toMatch(/opacity/)
  })

  it("says which versions hold a note that hasn't been sent, at 12 px", async () => {
    const panel = await open([version("v1", 1), version("v3", 3)], new Set(["v1"]))

    const rows = within(panel).getAllByRole("listitem")
    expect(within(rows[0]).queryByText("Draft")).toBeNull()
    expect(within(rows[1]).getByText("Draft")).toHaveClass("text-xs")
  })

  it("the trigger reads >= 4.5:1 in light and dark, resting and hovered — an older version included (CO-03)", () => {
    for (const [name, tone] of Object.entries(VERSION_TRIGGER_TONES)) {
      for (const theme of ["light", "dark"] as const) {
        for (const [surfaceName, surface] of Object.entries(SURFACES[theme])) {
          for (const hovered of [false, true]) {
            const ratio = triggerRatio(tone, theme, surface, hovered)
            expect(ratio, `${name} · ${theme} · ${surfaceName}${hovered ? " · hover" : ""}: ${ratio.toFixed(2)}:1`)
              .toBeGreaterThanOrEqual(4.5)
          }
        }
      }
    }
    // The old amber-700 was under the bar on the page — the reason for -800.
    expect(triggerRatio("bg-amber-500/15 text-amber-700", "light", SURFACES.light.page)).toBeLessThan(4.5)
  })

  it("wears the older-version tone while an older version is on screen, and lime for the newest", () => {
    const { rerender } = render(
      <ReviewVersionsPopover
        versions={[version("v1", 1), version("v2", 2, { current: true })]}
        currentNumber={2}
        value="v1"
        onChange={vi.fn()}
        uploaderName={() => null}
      />
    )
    const older = screen.getByRole("button", { name: "Version 1 — versions" })
    for (const cls of VERSION_TRIGGER_TONES.older.split(" ")) expect(older).toHaveClass(cls)
    expect(older).not.toHaveClass("text-amber-700")

    rerender(
      <ReviewVersionsPopover
        versions={[version("v1", 1), version("v2", 2, { current: true })]}
        currentNumber={2}
        value="v2"
        onChange={vi.fn()}
        uploaderName={() => null}
      />
    )
    const newest = screen.getByRole("button", { name: "Version 2 — versions" })
    for (const cls of VERSION_TRIGGER_TONES.newest.split(" ")) expect(newest).toHaveClass(cls)
  })

  it("prints the version number at 12 px", async () => {
    const panel = await open([version("v3", 3, { current: true })])
    const badge = within(panel).getByText("V3")
    expect(badge).toHaveClass("text-xs")
    const small = [...panel.querySelectorAll<HTMLElement>("*")]
      .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
      .filter((c) => /^text-\[(9|10|11)px\]$/.test(c))
    expect(small).toEqual([])
  })
})
