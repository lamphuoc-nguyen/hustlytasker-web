import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/*
 * E1 type roles in app/globals.css. Reads the stylesheet as text and checks only the role tokens, their @utility
 * aliases and the recipe comment, never the rest of the file (other tokens may change with owner sign-off).
 * That the classes compile is checked with @tailwindcss/node outside the repo (see the WP0.1 report).
 */

const raw = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "globals.css"), "utf8")
const css = raw.replace(/\/\*[\s\S]*?\*\//g, "")

/** Bodies of every top-level block whose header matches `header` (the text between its balanced braces). */
function blockBodies(source: string, header: RegExp): string[] {
  const bodies: string[] = []
  const re = new RegExp(header.source, "g")
  let match: RegExpExecArray | null
  while ((match = re.exec(source)) !== null) {
    const open = source.indexOf("{", match.index + match[0].length - 1)
    let depth = 0
    for (let i = open; i < source.length; i++) {
      if (source[i] === "{") depth++
      else if (source[i] === "}" && --depth === 0) {
        bodies.push(source.slice(open + 1, i))
        break
      }
    }
  }
  return bodies
}

/** `--name: value;` declarations in a block body. */
function declarations(body: string): Array<[string, string]> {
  return [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])
}

const themeBodies = blockBodies(css, /@theme(?:\s+inline)?\s*\{/)
const themeDecls = themeBodies.flatMap(declarations)

const ROLES = {
  page: { size: "1.5rem", lineHeight: "2rem", weight: "600" },
  section: { size: "1rem", lineHeight: "1.5rem", weight: "600" },
  body: { size: "0.875rem", lineHeight: "1.25rem", weight: "400" },
  meta: { size: "0.75rem", lineHeight: "1rem", weight: "500" },
} as const

describe("type role tokens (E1)", () => {
  it.each(Object.entries(ROLES))("--text-%s has its size, line height and weight inside @theme", (role, spec) => {
    const values = (name: string) => themeDecls.filter(([n]) => n === name).map(([, v]) => v)
    // Exactly one declaration each, so no later block can shadow the role.
    expect(values(`--text-${role}`)).toEqual([spec.size])
    expect(values(`--text-${role}--line-height`)).toEqual([spec.lineHeight])
    expect(values(`--text-${role}--font-weight`)).toEqual([spec.weight])
  })

  it("keeps every role at or above the 12 px floor", () => {
    for (const role of Object.keys(ROLES)) {
      const sizes = themeDecls.filter(([n]) => n === `--text-${role}`).map(([, v]) => v)
      expect(sizes, `--text-${role}`).toHaveLength(1)
      expect(sizes[0]).toMatch(/^\d*\.?\d+rem$/)
      expect(parseFloat(sizes[0]) * 16, `--text-${role} in px`).toBeGreaterThanOrEqual(12)
    }
  })

  it("leaves text-<role> a size only: no --color-<role> token makes it a colour too", () => {
    const names = themeDecls.map(([n]) => n)
    for (const role of Object.keys(ROLES)) {
      expect(names).not.toContain(`--color-${role}`)
    }
  })

  it("declares the role tokens in @theme, not as plain :root variables", () => {
    // A plain custom property would not create the text-page/… utilities.
    const rootBodies = blockBodies(css, /:root[^{]*\{/)
    const rootNames = rootBodies.flatMap(declarations).map(([n]) => n)
    for (const role of Object.keys(ROLES)) {
      expect(rootNames).not.toContain(`--text-${role}`)
    }
  })

  it("keeps the classes the recipes compose (font-heading, text-muted-foreground) defined in @theme", () => {
    const names = themeDecls.map(([n]) => n)
    expect(names).toContain("--font-heading")
    expect(names).toContain("--color-muted-foreground")
  })
})

describe("type role @utility aliases", () => {
  const applied = (name: string): string[] => {
    const bodies = blockBodies(css, new RegExp(`@utility\\s+${name}\\s*\\{`))
    expect(bodies, `@utility ${name} is defined once`).toHaveLength(1)
    const apply = bodies[0].match(/@apply\s+([^;]+);/)
    return apply ? apply[1].trim().split(/\s+/).sort() : []
  }

  it("type-page = font-heading + text-page", () => {
    expect(applied("type-page")).toEqual(["font-heading", "text-page"])
  })

  it("type-section = font-heading + text-section", () => {
    expect(applied("type-section")).toEqual(["font-heading", "text-section"])
  })

  it("type-body = text-body", () => {
    expect(applied("type-body")).toEqual(["text-body"])
  })

  it("type-meta = text-meta + text-muted-foreground", () => {
    expect(applied("type-meta")).toEqual(["text-meta", "text-muted-foreground"])
  })
})

/*
 * The meta role's colour is `--muted-foreground`. WCAG 2.x text contrast (>= 4.5:1, PLAN §2.5) on the fills meta text
 * sits on, in light (`:root, .light`) and dark (`.dark`, falling back to light for tokens it does not redefine). The
 * values are read from the stylesheet, not pinned here, so an owner-approved token change only fails if it breaks
 * contrast. A light `bg-secondary` fill is 4.1:1 and is left out on purpose (the recipe comment says so).
 */
describe("meta role contrast", () => {
  const tokens = (header: RegExp): Record<string, string> => {
    const bodies = blockBodies(css, header)
    expect(bodies.length, `${header} block`).toBeGreaterThan(0)
    return Object.fromEntries(bodies.flatMap(declarations).map(([n, v]) => [n.slice(2), v]))
  }
  const light = tokens(/:root,\s*\.light\s*\{/)
  const dark = { ...light, ...tokens(/(?:^|\n)\.dark\s*\{/) }

  const luminance = (hex: string): number => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex)
    if (!m) throw new Error(`${hex} is not a #rrggbb colour; extend this parser before changing the token format`)
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(m[1].slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string): number => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  it("matches WCAG on a known pair (sanity check of the formula)", () => {
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21, 5)
    expect(ratio("#767676", "#ffffff")).toBeCloseTo(4.54, 2)
  })

  it.each(["background", "card", "popover", "muted", "accent", "sidebar"])(
    "muted-foreground on %s is >= 4.5:1 in light and dark",
    (surface) => {
      for (const [mode, t] of [["light", light], ["dark", dark]] as const) {
        expect(ratio(t["muted-foreground"], t[surface]), `${mode}: muted-foreground on ${surface}`).toBeGreaterThanOrEqual(
          4.5,
        )
      }
    },
  )
})

/*
 * The recipes must be in the comment itself: "font-heading text-page" and friends also appear in the @utility @apply
 * lines, so searching the whole file would pass with the comment deleted.
 */
describe("type role recipes comment", () => {
  const comment = (raw.match(/\/\*[\s\S]*?\*\//g) ?? []).find((c) => c.includes("Type roles (E1)")) ?? ""

  it("sits right before the @theme block that declares the role tokens", () => {
    expect(comment, "the 'Type roles (E1)' comment").not.toBe("")
    const after = raw.slice(raw.indexOf(comment) + comment.length)
    expect(after).toMatch(/^\s*@theme\s*\{\s*--text-page\s*:/)
  })

  it.each([
    ["page title", "`font-heading text-page`"],
    ["section title", "`font-heading text-section`"],
    ["body", "`text-body`"],
    ["meta", "`text-meta text-muted-foreground`"],
  ])("documents the %s recipe %s", (role, recipe) => {
    const line = comment.split("\n").find((l) => new RegExp(`^\\s*\\*\\s+${role}\\s+=`).test(l))
    expect(line, `recipe line for ${role}`).toBeDefined()
    expect(line).toContain(recipe)
  })
})
