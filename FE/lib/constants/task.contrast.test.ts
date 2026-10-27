import { createElement } from "react"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { TASK_STATUSES } from "@/lib/api"
import { TASK_STATUS_LABELS, TASK_STATUS_STYLES } from "@/lib/constants/task"
import { cn } from "@/lib/utils"
import FeedbackBadge, { FEEDBACK_BADGE_TONE } from "@/components/dashboard/feedback-badge"
import { badgeVariants } from "@/components/reui/badge"
import { PORTAL_STATUS_STYLES, invoiceStatusStyle } from "@/lib/constants/portal"
import { rolePillStyles } from "@/components/dashboard/members-view"
import { AVATAR_PALETTE, tierStyles } from "@/components/dashboard/client-tier"

/**
 * WP2.F (E7): every status and semantic text in the remaining class maps is >= 4.5:1 on its own tint, in light AND dark,
 * on the surfaces those badges sit on (card, page and menu in light; page and menu in dark — the dark card is the page).
 * The same method as lib/task-status.contrast.test.ts (WP0.3's stage chips): a tint (`bg-x/10`) is the colour at that
 * alpha, composited over the surface underneath, and the text over that fill.
 *
 * Where the numbers come from:
 * - Palette shades: Tailwind 4.3.3 `node_modules/tailwindcss/theme.css` (oklch), converted to sRGB with the OKLab
 *   matrices and clipped per channel, as the browser draws them. They equal Tailwind's published hex values.
 * - Tokens: `app/globals.css` (`:root` light, `.dark` dark).
 *
 * A class whose shade or token is missing below fails the test instead of being skipped — add its value from the same
 * sources.
 */

const PALETTE: Record<string, string> = {
  "sky-300": "#74d4ff",
  "sky-400": "#00bcff",
  "sky-500": "#00a6f4",
  "sky-600": "#0084d1",
  "sky-700": "#0069a8",
  "violet-300": "#c4b4ff",
  "violet-400": "#a684ff",
  "violet-500": "#8e51ff",
  "violet-600": "#7f22fe",
  "violet-700": "#7008e7",
  "amber-300": "#ffd230",
  "amber-400": "#ffb900",
  "amber-500": "#fe9a00",
  "amber-600": "#e17100",
  "amber-700": "#bb4d00",
  "amber-800": "#973c00",
  "emerald-300": "#5ee9b5",
  "emerald-400": "#00d492",
  "emerald-500": "#00bc7d",
  "emerald-600": "#009966",
  "emerald-700": "#007a55",
  "emerald-800": "#006045",
  "blue-300": "#8ec5ff",
  "blue-400": "#51a2ff",
  "blue-500": "#2b7fff",
  "blue-600": "#155dfc",
  "blue-700": "#1447e6",
  "indigo-300": "#a3b3ff",
  "indigo-400": "#7c86ff",
  "indigo-500": "#615fff",
  "indigo-600": "#4f39f6",
  "indigo-700": "#432dd7",
  // WP3.D (role pills, client tiers, portal statuses): same source, same conversion.
  "violet-800": "#5d0ec0",
  "rose-300": "#ffa1ad",
  "rose-400": "#ff637e",
  "rose-500": "#ff2056",
  "rose-700": "#c70036",
  "rose-800": "#a50036",
  "cyan-300": "#53eafd",
  "cyan-400": "#00d3f2",
  "cyan-500": "#00b8db",
  "cyan-700": "#007595",
  "cyan-800": "#005f78",
  "red-300": "#ffa2a2",
  "red-400": "#ff6467",
  "red-500": "#fb2c36",
  "red-700": "#c10007",
  "slate-300": "#cad5e2",
  "slate-400": "#90a1b9",
  "slate-600": "#45556c",
  white: "#ffffff",
}

const TOKENS: Record<string, { light: string; dark: string }> = {
  background: { light: "#f2f1eb", dark: "#000000" },
  card: { light: "#faf9f4", dark: "#131312" },
  popover: { light: "#ffffff", dark: "#262624" },
  primary: { light: "#b7f34a", dark: "#b7f34a" },
  "primary-foreground": { light: "#171816", dark: "#171816" },
  "primary-ink": { light: "#3f6212", dark: "#b7f34a" },
  secondary: { light: "#dedbd0", dark: "#3a3935" },
  "secondary-foreground": { light: "#171816", dark: "#e5e5e2" },
  muted: { light: "#e7e5e4", dark: "#262624" },
  "muted-foreground": { light: "#656760", dark: "#b7b5a9" },
  destructive: { light: "#b91c1c", dark: "#f87171" },
  "destructive-foreground": { light: "#ffffff", dark: "#171816" },
  input: { light: "#e5e5e5", dark: "#52514a" },
}

type Theme = "light" | "dark"
type RGB = [number, number, number]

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

const isText = (c: string) => c.startsWith("text-") && !/^text-(xs|sm|base|lg|xl|\d|\[)/.test(c)
const isBg = (c: string) => c.startsWith("bg-") && !c.startsWith("bg-clip")

/**
 * The text and fill a class string paints in one theme. Light reads the unprefixed classes; dark reads the `dark:` ones
 * and falls back to the unprefixed ones (a token changes value by itself). The last class of a kind wins, as with
 * `cn()`. State variants (`hover:`…) are ignored; a hovered fill is checked by passing it explicitly.
 */
function painted(classes: string, theme: Theme): { text: Paint; bg: Paint | null } {
  const all = classes.split(/\s+/).filter(Boolean)
  const plain = all.filter((c) => !c.includes(":"))
  const dark = all.filter((c) => c.startsWith("dark:") && c.split(":").length === 2).map((c) => c.slice(5))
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
    expect(contrast(hexToRgb("#171816"), hexToRgb("#b7f34a"))).toBeCloseTo(13.52, 1)
    expect(contrast(hexToRgb("#3f6212"), hexToRgb("#f2f1eb"))).toBeCloseTo(6.25, 1)
  })

  it("reproduces the audit (DESIGN-SYSTEM §3): the old -600 status text was under 4.5:1 in light", () => {
    const card = SURFACES.light.card
    expect(ratioOn("bg-amber-500/10 text-amber-600", "light", card)).toBeCloseTo(2.82, 1)
    expect(ratioOn("bg-emerald-500/10 text-emerald-600", "light", card)).toBeLessThan(4.5)
    expect(ratioOn("bg-sky-500/10 text-sky-600", "light", card)).toBeLessThan(4.5)
    expect(ratioOn("bg-blue-500/10 text-blue-600", "light", card)).toBeLessThan(4.5)
    // FeedbackBadge's old amber-700 on its 15 % tint, and the reui solid fills with white text.
    expect(ratioOn("bg-amber-500/15 text-amber-700", "light", card)).toBeLessThan(4.5)
    expect(ratioOn("bg-amber-500 text-white", "light", card)).toBeLessThan(3)
    expect(ratioOn("bg-sky-500 text-white", "light", card)).toBeLessThan(3)
    // Dark -400 under a menu: indigo dropped under 4.5:1.
    expect(ratioOn("bg-indigo-500/10 text-indigo-400", "dark", SURFACES.dark.popover)).toBeLessThan(4.5)
  })

  it("refuses a colour it has no value for instead of passing it", () => {
    expect(() => ratioOn("bg-teal-500/10 text-teal-800", "light", SURFACES.light.card)).toThrow(/teal/)
  })
})

describe("TASK_STATUS_STYLES — status badges outside StatusChip", () => {
  it.each(TASK_STATUSES.map((s) => [TASK_STATUS_LABELS[s], s] as const))(
    "%s: text >= 4.5:1 on its tint, light (card, page, menu) and dark (page, menu)",
    (_label, status) => {
      expectAA(`TASK_STATUS_STYLES["${status}"]`, TASK_STATUS_STYLES[status])
    }
  )

  it("has one style per status the app knows, and no -600 / -400 text left", () => {
    expect(Object.keys(TASK_STATUS_STYLES).sort()).toEqual([...TASK_STATUSES].sort())
    for (const classes of Object.values(TASK_STATUS_STYLES)) {
      expect(classes).not.toMatch(/(^|\s)(dark:)?text-[a-z]+-(400|600)(\s|$)/)
    }
  })

  it("changes only the text colours: the tints and Cancelled's strike-through stay", () => {
    const fills = Object.fromEntries(
      Object.entries(TASK_STATUS_STYLES).map(([status, classes]) => [status, classes.split(" ").filter(isBg)])
    )
    expect(fills).toEqual({
      "Đang đợi giao": ["bg-muted"],
      "Nhận task": ["bg-sky-500/10"],
      "Đang thực hiện": ["bg-violet-500/10"],
      Revision: ["bg-amber-500/10"],
      "Quá hạn": ["bg-destructive/10"],
      "Hoàn tất": ["bg-emerald-500/10"],
      "Đã huỷ": ["bg-muted"],
      "Đã nộp video (nội bộ)": ["bg-blue-500/10"],
      "Đang sửa feedback (nội bộ)": ["bg-amber-500/10"],
      "Đã sửa feedback (nội bộ)": ["bg-blue-500/10"],
      "Đã gửi video (khách)": ["bg-indigo-500/10"],
      "Đã nhận feedback (khách)": ["bg-amber-500/10"],
      "Đã sửa feedback (khách)": ["bg-indigo-500/10"],
    })
    expect(TASK_STATUS_STYLES["Đã huỷ"]).toContain("line-through")
  })

  it("keeps every label as it was (no wording change in WP2.F)", () => {
    expect(TASK_STATUS_LABELS).toEqual({
      "Đang đợi giao": "Waiting to assign",
      "Nhận task": "Assigned",
      "Đang thực hiện": "In progress",
      Revision: "Revision",
      "Quá hạn": "Overdue",
      "Hoàn tất": "Completed",
      "Đã huỷ": "Cancelled",
      "Đã nộp video (nội bộ)": "Submitted for review",
      "Đang sửa feedback (nội bộ)": "Fixing internal feedback",
      "Đã sửa feedback (nội bộ)": "Internal feedback fixed",
      "Đã gửi video (khách)": "Sent to client",
      "Đã nhận feedback (khách)": "Client requested changes",
      "Đã sửa feedback (khách)": "Client feedback fixed",
    })
  })
})

describe("FeedbackBadge — the open-notes counter", () => {
  it("is >= 4.5:1 on its tint in light and dark", () => {
    expectAA("FEEDBACK_BADGE_TONE", FEEDBACK_BADGE_TONE)
    expect(FEEDBACK_BADGE_TONE.split(" ")).toContain("text-amber-800")
  })

  it("renders with that tone, the count and its title; nothing at zero", () => {
    const { container, rerender } = render(createElement(FeedbackBadge, { count: 3 }))
    const badge = screen.getByTitle("3 open feedback notes")
    expect(badge).toHaveTextContent("3")
    for (const cls of FEEDBACK_BADGE_TONE.split(" ")) expect(badge).toHaveClass(cls)
    expect(badge.className).not.toMatch(/text-amber-700/)

    // A screen reader hears what the number counts; sighted users see the number only.
    const spoken = badge.querySelector(".sr-only")
    expect(spoken).toHaveTextContent("open feedback notes")
    expect(badge).toHaveTextContent(/^3 open feedback notes$/)

    rerender(createElement(FeedbackBadge, { count: 1 }))
    expect(screen.getByTitle("1 open feedback note")).toHaveTextContent(/^1 open feedback note$/)

    rerender(createElement(FeedbackBadge, { count: 120 }))
    expect(screen.getByTitle("120 open feedback notes")).toHaveTextContent(/^99\+ open feedback notes$/)

    rerender(createElement(FeedbackBadge, { count: 0 }))
    expect(container).toBeEmptyDOMElement()
  })
})

describe("reui Badge — every variant that sets a text colour", () => {
  const COLOURED = [
    "default",
    "secondary",
    "info",
    "success",
    "warning",
    "destructive",
    "primary-light",
    "warning-light",
    "success-light",
    "info-light",
    "destructive-light",
    "primary-outline",
    "warning-outline",
    "success-outline",
    "info-outline",
    "destructive-outline",
  ] as const

  it.each(COLOURED)("%s: text >= 4.5:1 on its fill, light and dark", (variant) => {
    expectAA(`badge ${variant}`, cn(badgeVariants({ variant })))
  })

  it("puts ink, never white, on the solid info / success / warning fills", () => {
    for (const variant of ["info", "success", "warning"] as const) {
      const classes = cn(badgeVariants({ variant })).split(" ")
      expect(classes).toContain("text-primary-foreground")
      expect(classes).not.toContain("text-white")
    }
  })

  it("leaves `outline` without a colour of its own (it reads the text around it)", () => {
    expect(() => painted(cn(badgeVariants({ variant: "outline" })), "light")).toThrow(/No text colour/)
  })
})

describe("WP3.D — the remaining -600 pills and plain semantic text (AUDIT 1.5)", () => {
  it.each(Object.entries(PORTAL_STATUS_STYLES))("portal status %s: >= 4.5:1 on its tint, light and dark", (status, classes) => {
    expectAA(`PORTAL_STATUS_STYLES.${status}`, classes)
  })

  it.each(["PAID", "PARTIALLY_PAID", "SENT", "OVERDUE", "VOID", "DRAFT"])(
    "portal invoice status %s: >= 4.5:1 on its tint, light and dark",
    (status) => {
      expectAA(`invoiceStatusStyle(${status})`, invoiceStatusStyle(status))
    }
  )

  it.each(Object.entries(rolePillStyles))("Members role pill %s: >= 4.5:1 on its tint, light and dark", (role, classes) => {
    expectAA(`rolePillStyles.${role}`, classes ?? "")
  })

  it.each(Object.entries(tierStyles))("client tier %s: >= 4.5:1 on its tint, light and dark", (tier, classes) => {
    expectAA(`tierStyles.${tier}`, classes)
  })

  it.each(AVATAR_PALETTE.map((classes, i) => [i, classes] as const))(
    "brand avatar colour %i: the initials are >= 4.5:1 on their tint, light and dark",
    (_i, classes) => {
      expectAA(`AVATAR_PALETTE[${_i}]`, classes)
    }
  )

  it("plain amber / emerald text on paper is -800 in light (the -600 read 2.8:1 and 3.2:1)", () => {
    expectAA("plain amber", "text-amber-800 dark:text-amber-400")
    expectAA("plain emerald", "text-emerald-800 dark:text-emerald-400")
    expect(ratioOn("text-amber-600", "light", SURFACES.light.page)).toBeLessThan(3)
    expect(ratioOn("text-emerald-600", "light", SURFACES.light.page)).toBeLessThan(4.5)
  })

  it("no light -600 text is left in these maps (icons may keep -600/-700 where they clear 3:1)", () => {
    const maps = [
      ...Object.values(PORTAL_STATUS_STYLES),
      ...Object.values(rolePillStyles),
      ...Object.values(tierStyles),
      ...AVATAR_PALETTE,
    ]
    for (const classes of maps) expect(classes).not.toMatch(/(^|\s)text-(amber|emerald|sky|violet|cyan|rose|red|blue)-600(\s|$)/)
  })
})
