import { describe, expect, it } from "vitest"

import { COLUMN_BADGE_STYLES, BOARD_COLUMNS, type TaskColumn } from "@/lib/task-status"
import { STATUS_CHIP_MUTED } from "@/components/ui/status-chip"
import { PERSON_CHIP_TONES } from "@/components/ui/person-chip"
import { ROLE_TAG_TONE } from "@/components/dashboard/role-tag"
import { NEXT_STEP_STRIP_TONE } from "@/components/dashboard/next-step-strip"
import { FEEDBACK_CUE_TONES } from "@/components/dashboard/review/feedback-cue-chips"
import { DELIVERY_LINK_TONE } from "@/components/dashboard/task-view/delivery-link"

/**
 * WCAG 2.x text contrast for every chip colour WP0.3 ships (PLAN.md §2.5: text >= 4.5:1 in light AND dark), on the
 * surfaces the chips really sit on. A tint (`bg-x/10`) compiles to `color-mix(in oklab, x 10%, transparent)`, i.e. the
 * colour at that alpha, which the browser composites over the surface underneath — done here the same way.
 *
 * Where the numbers come from:
 * - Palette shades: Tailwind 4.3.3 `node_modules/tailwindcss/theme.css` (oklch), converted to sRGB with the OKLab
 *   matrices and clipped per channel, as the browser draws them on an sRGB screen. They equal Tailwind's published hex
 *   values. e.g. amber-800 `oklch(47.3% 0.137 46.201)` → #973c00.
 * - Tokens: `app/globals.css` (`:root` light, `.dark` dark). Dark `--card` equals `--background` (#171816).
 *
 * If a class in a map uses a shade or token missing from these tables, the test fails rather than skipping it — add
 * the value (from the same sources) and the check runs.
 */

const PALETTE: Record<string, string> = {
  "slate-400": "#90a1b9",
  "blue-300": "#8ec5ff",
  "blue-400": "#51a2ff",
  "blue-500": "#2b7fff",
  "blue-700": "#1447e6",
  "orange-300": "#ffb86a",
  "orange-400": "#ff8904",
  "orange-500": "#ff6900",
  "orange-700": "#ca3500",
  "orange-800": "#9f2d00",
  "cyan-300": "#53eafd",
  "cyan-400": "#00d3f2",
  "cyan-500": "#00b8db",
  "cyan-700": "#007595",
  "cyan-800": "#005f78",
  "amber-300": "#ffd230",
  "amber-400": "#ffb900",
  "amber-500": "#fe9a00",
  "amber-700": "#bb4d00",
  "amber-800": "#973c00",
  "emerald-300": "#5ee9b5",
  "emerald-400": "#00d492",
  "emerald-500": "#00bc7d",
  "emerald-700": "#007a55",
  "emerald-800": "#006045",
  "pink-300": "#fda5d5",
  "pink-400": "#fb64b6",
  "pink-500": "#f6339a",
  "pink-700": "#c6005c",
}

const TOKENS: Record<string, { light: string; dark: string }> = {
  background: { light: "#f2f1eb", dark: "#171816" },
  foreground: { light: "#191a17", dark: "#c3c0b6" },
  card: { light: "#faf9f4", dark: "#171816" },
  popover: { light: "#ffffff", dark: "#262624" },
  primary: { light: "#b7f34a", dark: "#b7f34a" },
  "primary-ink": { light: "#3f6212", dark: "#b7f34a" },
  muted: { light: "#e7e5e4", dark: "#262624" },
  "muted-foreground": { light: "#656760", dark: "#b7b5a9" },
}

type Theme = "light" | "dark"
type RGB = [number, number, number]

/** The surfaces a chip sits on: card and page in light (PLAN §3 WP0.3), the dark page (= card), and menus. */
const SURFACES: Record<Theme, Record<string, string>> = {
  light: { card: TOKENS.card.light, page: TOKENS.background.light, popover: TOKENS.popover.light },
  dark: { page: TOKENS.background.dark, popover: TOKENS.popover.dark },
}

function hexToRgb(hex: string): RGB {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `fg` at `alpha` over `bg` — how the browser composites a translucent fill. */
function over(fg: RGB, alpha: number, bg: RGB): RGB {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB
}

function colourOf(name: string, theme: Theme): RGB {
  const token = TOKENS[name]
  if (token) return hexToRgb(token[theme])
  const shade = PALETTE[name]
  if (shade) return hexToRgb(shade)
  throw new Error(`No sRGB value for "${name}" — add it from tailwindcss/theme.css or app/globals.css`)
}

interface Paint {
  name: string
  alpha: number
}

/** "bg-amber-500/10" → { name: "amber-500", alpha: 0.1 }. */
function paint(cls: string, prefix: "bg-" | "text-"): Paint {
  const [name, a] = cls.slice(prefix.length).split("/")
  return { name, alpha: a ? Number(a) / 100 : 1 }
}

/**
 * The text and fill classes a class string paints in one theme. Light reads the unprefixed classes; dark reads the
 * `dark:` ones and falls back to the unprefixed ones (a token like `text-primary-ink` changes value by itself). The
 * last class of a kind wins, as with `cn()` (tailwind-merge), so "container + label" strings compose.
 * State variants (`hover:`, `focus-visible:`…) are ignored here; a hovered fill is checked by passing it explicitly.
 */
function painted(classes: string, theme: Theme): { text: Paint; bg: Paint | null } {
  const all = classes.split(/\s+/).filter(Boolean)
  const plain = all.filter((c) => !c.includes(":"))
  const dark = all.filter((c) => c.startsWith("dark:") && c.split(":").length === 2).map((c) => c.slice(5))
  const isText = (c: string) => c.startsWith("text-") && !/^text-(xs|sm|base|lg|xl|\d|\[)/.test(c)
  const isBg = (c: string) => c.startsWith("bg-") && !c.startsWith("bg-clip")
  const pick = (pred: (c: string) => boolean) =>
    (theme === "dark" ? dark.findLast(pred) : undefined) ?? plain.findLast(pred)
  const text = pick(isText)
  if (!text) throw new Error(`No text colour in "${classes}"`)
  const bg = pick(isBg)
  return {
    text: paint(text, "text-"),
    bg: bg && bg !== "bg-transparent" ? paint(bg, "bg-") : null,
  }
}

/** The text's contrast on its own fill, laid over `surface`. */
function ratioOn(classes: string, theme: Theme, surface: string): number {
  const { text, bg } = painted(classes, theme)
  const base = hexToRgb(surface)
  const fill = bg ? over(colourOf(bg.name, theme), bg.alpha, base) : base
  const ink = over(colourOf(text.name, theme), text.alpha, fill)
  return contrast(ink, fill)
}

function expectAA(name: string, classes: string) {
  for (const theme of ["light", "dark"] as const) {
    for (const [surfaceName, surface] of Object.entries(SURFACES[theme])) {
      const ratio = ratioOn(classes, theme, surface)
      expect(ratio, `${name} · ${theme} · on ${surfaceName}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
    }
  }
}

describe("the contrast helper", () => {
  it("matches the WCAG reference points", () => {
    expect(contrast(hexToRgb("#000000"), hexToRgb("#ffffff"))).toBeCloseTo(21, 5)
    // design-system facts quoted in DESIGN-SYSTEM.md §3: ink on lime 13.52, primary-ink on paper 6.25
    expect(contrast(hexToRgb("#171816"), hexToRgb("#b7f34a"))).toBeCloseTo(13.52, 1)
    expect(contrast(hexToRgb("#3f6212"), hexToRgb("#f2f1eb"))).toBeCloseTo(6.25, 1)
  })

  it("reproduces PLAN-REVIEW #15: -700 text on its 10% tint was under 4.5:1", () => {
    // amber-700 4.43 / 4.15 and orange-700 4.45 / 4.17 (card / page) in the review; within rounding here.
    expect(ratioOn("bg-amber-500/10 text-amber-700", "light", SURFACES.light.card)).toBeLessThan(4.5)
    expect(ratioOn("bg-amber-500/10 text-amber-700", "light", SURFACES.light.page)).toBeCloseTo(4.15, 1)
    expect(ratioOn("bg-orange-500/10 text-orange-700", "light", SURFACES.light.page)).toBeCloseTo(4.18, 1)
    expect(ratioOn("bg-cyan-500/10 text-cyan-700", "light", SURFACES.light.page)).toBeLessThan(4.5)
    expect(ratioOn("bg-emerald-500/10 text-emerald-700", "light", SURFACES.light.page)).toBeLessThan(4.5)
  })

  it("refuses a colour it has no value for instead of passing it", () => {
    expect(() => ratioOn("bg-teal-500/10 text-teal-800", "light", SURFACES.light.card)).toThrow(/teal/)
  })
})

describe("COLUMN_BADGE_STYLES — stage chips", () => {
  it.each(BOARD_COLUMNS)("%s: text >= 4.5:1 on its tint, light (card, page, menu) and dark (page, menu)", (column) => {
    expectAA(`COLUMN_BADGE_STYLES.${column}`, COLUMN_BADGE_STYLES[column as TaskColumn])
  })

  it("uses -800 light text for orange, cyan, amber and emerald, and leaves the dark classes at -300 (PLAN-REVIEW #15)", () => {
    const expected: Partial<Record<TaskColumn, string>> = {
      revisions: "orange",
      supervisor: "cyan",
      client: "amber",
      approved: "emerald",
    }
    for (const [column, hue] of Object.entries(expected)) {
      const classes = COLUMN_BADGE_STYLES[column as TaskColumn].split(" ")
      expect(classes).toContain(`text-${hue}-800`)
      expect(classes).not.toContain(`text-${hue}-700`)
      expect(classes).toContain(`dark:text-${hue}-300`)
    }
    // Unchanged ones.
    expect(COLUMN_BADGE_STYLES.inProgress).toContain("text-blue-700")
    expect(COLUMN_BADGE_STYLES.posted).toContain("text-pink-700")
    expect(COLUMN_BADGE_STYLES.todo).toBe("border-border bg-muted text-muted-foreground")
  })
})

describe("WP0.3 components — every text colour they add", () => {
  it("StatusChip: the no-stage (unknown, Cancelled) tone", () => {
    expectAA("STATUS_CHIP_MUTED", STATUS_CHIP_MUTED)
  })

  it("PersonChip: someone else, and the viewer's 'You' (name and role word)", () => {
    expectAA("person other · name", PERSON_CHIP_TONES.other.chip)
    expectAA("person other · role", `${PERSON_CHIP_TONES.other.chip} ${PERSON_CHIP_TONES.other.role}`)
    expectAA("person you · name", PERSON_CHIP_TONES.you.chip)
    expectAA("person you · role", `${PERSON_CHIP_TONES.you.chip} ${PERSON_CHIP_TONES.you.role}`)
  })

  it("PersonChip D13: a removed person's name and marker word, inside the chip and on its own line", () => {
    expectAA("person removed · name", PERSON_CHIP_TONES.removed.chip)
    expectAA("person removed · marker in the chip", `${PERSON_CHIP_TONES.removed.chip} ${PERSON_CHIP_TONES.removed.role}`)
    // Under the chip it sits on whatever holds it: card and page in light, page and menus in dark.
    expectAA("person removed · marker below", PERSON_CHIP_TONES.removed.marker)
  })

  it("RoleTag: the neutral pill", () => {
    expectAA("role tag", ROLE_TAG_TONE.pill)
    // The icon is meaningful non-text next to the word: >= 3:1.
    expectAA("role tag · icon (held to the text bar)", `bg-card ${ROLE_TAG_TONE.icon}`)
  })

  it("NextStepStrip: the label (primary-ink) and the line on the strip's tint", () => {
    expectAA("strip · label", `${NEXT_STEP_STRIP_TONE.container} ${NEXT_STEP_STRIP_TONE.label}`)
    expectAA("strip · line", `${NEXT_STEP_STRIP_TONE.container} ${NEXT_STEP_STRIP_TONE.line}`)
  })

  it("Feedback cue chips: version/timecode accent and the neutral source chip", () => {
    expectAA("cue · accent", FEEDBACK_CUE_TONES.accent)
    expectAA("cue · accent hovered", `${FEEDBACK_CUE_TONES.accent} ${FEEDBACK_CUE_TONES.accentHover.replace("hover:", "")}`)
    expectAA("cue · neutral", FEEDBACK_CUE_TONES.neutral)
    expectAA("cue · neutral icon", `bg-card ${FEEDBACK_CUE_TONES.neutralIcon}`)
  })

  it("DeliveryLink: the label and the address", () => {
    expectAA("delivery · label", `${DELIVERY_LINK_TONE.container} ${DELIVERY_LINK_TONE.label}`)
    expectAA("delivery · link", `${DELIVERY_LINK_TONE.container} ${DELIVERY_LINK_TONE.link}`)
  })
})
